package io.github.rya112.myboard;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;
import javax.crypto.AEADBadTagException;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.HttpsURLConnection;

/**
 * Captura com IA (#41). Guarda a chave da API da Anthropic e faz a chamada; o lado web
 * (src/ia.ts) monta o pedido e lê a resposta, mas nunca vê a chave.
 *
 * - A chave fica cifrada com AES-GCM por uma chave do Android Keystore, que não sai do
 *   aparelho. O texto cifrado fica nas preferências do app, fora do backup do Android e da
 *   transferência entre aparelhos (res/xml/data_extraction_rules.xml) e fora do backup do
 *   próprio app (que só leva o banco).
 * - O endereço é fixo: a chave só vai para api.anthropic.com, por HTTPS.
 * - A chave não aparece em log nem volta para o lado web.
 */
@CapacitorPlugin(name = "Ia")
public class IaPlugin extends Plugin {

    private static final String ENDERECO = "https://api.anthropic.com/v1/messages";
    private static final String ALIAS = "myboard-ia";
    private static final String PREFERENCIAS = "ia";
    private static final Pattern FORMATO_CHAVE = Pattern.compile("^sk-ant-[A-Za-z0-9_-]{20,300}$");
    private static final Pattern FORMATO_VERSAO = Pattern.compile("^\\d{4}-\\d{2}-\\d{2}$");
    /** O pedido é uma anotação curta e as instruções; a resposta, um JSON pequeno. */
    private static final int MAX_PEDIDO = 64 * 1024;
    private static final int MAX_RESPOSTA = 256 * 1024;
    private static final int TEMPO_CONEXAO_MS = 10_000;
    private static final int TEMPO_RESPOSTA_MS = 30_000;

    /** A chamada não segura a fila dos outros plugins (banco, notificações). */
    private final ExecutorService rede = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void temChave(PluginCall call) {
        JSObject r = new JSObject();
        r.put("tem", lerChave() != null);
        call.resolve(r);
    }

    @PluginMethod
    public void salvarChave(PluginCall call) {
        String chave = call.getString("chave");
        if (chave == null || !FORMATO_CHAVE.matcher(chave).matches()) {
            call.reject("Chave em formato inválido.");
            return;
        }
        try {
            Cipher cifra = Cipher.getInstance("AES/GCM/NoPadding");
            cifra.init(Cipher.ENCRYPT_MODE, chaveDoCofre());
            byte[] cifrado = cifra.doFinal(chave.getBytes(StandardCharsets.UTF_8));
            boolean gravou = preferencias().edit()
                .putString("iv", Base64.encodeToString(cifra.getIV(), Base64.NO_WRAP))
                .putString("chave", Base64.encodeToString(cifrado, Base64.NO_WRAP))
                .commit();
            if (!gravou) throw new IOException("preferências não gravaram");
            call.resolve();
        } catch (GeneralSecurityException | IOException e) {
            call.reject("Não foi possível guardar a chave no cofre do Android.");
        }
    }

    @PluginMethod
    public void apagarChave(PluginCall call) {
        apagar();
        call.resolve();
    }

    /** POST do `corpo` (JSON) para a API; devolve o status HTTP e o corpo da resposta (status 0: sem conexão). */
    @PluginMethod
    public void capturar(PluginCall call) {
        String versao = call.getString("versao");
        String corpo = call.getString("corpo");
        if (versao == null || !FORMATO_VERSAO.matcher(versao).matches() || corpo == null || corpo.length() > MAX_PEDIDO) {
            call.reject("Pedido inválido.");
            return;
        }
        String chave = lerChave();
        if (chave == null) {
            call.reject("Sem chave.", "SEM_CHAVE");
            return;
        }
        rede.execute(() -> {
            JSObject r = new JSObject();
            HttpsURLConnection conexao = null;
            try {
                conexao = (HttpsURLConnection) new URL(ENDERECO).openConnection();
                conexao.setConnectTimeout(TEMPO_CONEXAO_MS);
                conexao.setReadTimeout(TEMPO_RESPOSTA_MS);
                conexao.setInstanceFollowRedirects(false);
                conexao.setUseCaches(false);
                conexao.setRequestMethod("POST");
                conexao.setDoOutput(true);
                conexao.setRequestProperty("content-type", "application/json");
                conexao.setRequestProperty("x-api-key", chave);
                conexao.setRequestProperty("anthropic-version", versao);
                byte[] bytes = corpo.getBytes(StandardCharsets.UTF_8);
                conexao.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream saida = conexao.getOutputStream()) {
                    saida.write(bytes);
                }
                int status = conexao.getResponseCode();
                InputStream entrada = status >= 400 ? conexao.getErrorStream() : conexao.getInputStream();
                r.put("status", status);
                r.put("corpo", entrada == null ? "" : lerAte(entrada, MAX_RESPOSTA));
            } catch (IOException e) {
                r.put("status", 0);
                r.put("corpo", "");
            } finally {
                if (conexao != null) conexao.disconnect();
            }
            call.resolve(r);
        });
    }

    @Override
    protected void handleOnDestroy() {
        rede.shutdownNow();
        super.handleOnDestroy();
    }

    private SharedPreferences preferencias() {
        return getContext().getSharedPreferences(PREFERENCIAS, Context.MODE_PRIVATE);
    }

    private static SecretKey chaveDoCofre() throws GeneralSecurityException, IOException {
        KeyStore cofre = KeyStore.getInstance("AndroidKeyStore");
        cofre.load(null);
        if (cofre.containsAlias(ALIAS)) {
            return ((KeyStore.SecretKeyEntry) cofre.getEntry(ALIAS, null)).getSecretKey();
        }
        KeyGenerator gerador = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        gerador.init(
            new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        );
        return gerador.generateKey();
    }

    /** A chave, ou null se não houver ou não abrir (ex.: o cofre foi apagado). */
    private String lerChave() {
        SharedPreferences p = preferencias();
        String iv = p.getString("iv", null);
        String cifrado = p.getString("chave", null);
        if (iv == null || cifrado == null) return null;
        try {
            Cipher cifra = Cipher.getInstance("AES/GCM/NoPadding");
            cifra.init(Cipher.DECRYPT_MODE, chaveDoCofre(), new GCMParameterSpec(128, Base64.decode(iv, Base64.NO_WRAP)));
            return new String(cifra.doFinal(Base64.decode(cifrado, Base64.NO_WRAP)), StandardCharsets.UTF_8);
        } catch (AEADBadTagException | KeyPermanentlyInvalidatedException | IllegalArgumentException e) {
            // Não abre mais (o cofre foi trocado ou o texto estragou): some de vez, e a tela
            // pede a chave de novo.
            apagar();
            return null;
        } catch (GeneralSecurityException | IOException e) {
            // Falha passageira do cofre: tenta de novo no próximo pedido.
            return null;
        }
    }

    private void apagar() {
        preferencias().edit().clear().commit();
        try {
            KeyStore cofre = KeyStore.getInstance("AndroidKeyStore");
            cofre.load(null);
            if (cofre.containsAlias(ALIAS)) cofre.deleteEntry(ALIAS);
        } catch (GeneralSecurityException | IOException e) {
            // Sem o texto cifrado, a chave do cofre não abre nada.
        }
    }

    private static String lerAte(InputStream entrada, int limite) throws IOException {
        try (InputStream in = entrada) {
            ByteArrayOutputStream saida = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int lidos;
            while ((lidos = in.read(buffer)) != -1) {
                if (saida.size() + lidos > limite) throw new IOException("resposta grande demais");
                saida.write(buffer, 0, lidos);
            }
            return saida.toString("UTF-8");
        }
    }
}
