package io.github.rya112.myboard;

import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * Recebe texto do "Compartilhar" de outros apps (ACTION_SEND, text/plain) e entrega
 * para a captura (src/compartilhar.ts). Nada é gravado aqui: a pessoa ainda confirma.
 *
 * No outro sentido, envia um arquivo (o backup, já cifrado) pela tela de compartilhar do
 * Android, para a pessoa escolher onde guardar.
 */
@CapacitorPlugin(name = "Compartilhar")
public class CompartilharPlugin extends Plugin {

    /** Limite de texto aceito de uma vez; a captura corta de novo do lado web. */
    private static final int MAX_TEXTO = 1000;

    /** Texto que abriu o app, esperando a tela pedir. */
    private String pendente;

    /** Pasta no cache do app exposta pelo FileProvider (res/xml/file_paths.xml). */
    private static final String PASTA_ENVIOS = "backup";

    /** Envios antigos saem do cache depois disso (o app de destino já copiou). */
    private static final long VALIDADE_ENVIO_MS = 24L * 60 * 60 * 1000;

    @Override
    public void load() {
        pendente = textoDe(getActivity().getIntent());
        // Não entrega de novo se a tela recarregar. Só troca a intent do compartilhar: a de um
        // botão de notificação tem que chegar ao plugin de notificações, que a lê depois.
        if (pendente != null) getActivity().setIntent(new Intent(Intent.ACTION_MAIN));
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        String texto = textoDe(intent);
        if (texto == null) return;
        if (hasListeners("texto")) {
            JSObject dados = new JSObject();
            dados.put("texto", texto);
            notifyListeners("texto", dados);
        } else {
            pendente = texto;
        }
    }

    /** Grava `texto` em `nome` no cache e abre a tela de compartilhar com o arquivo. */
    @PluginMethod
    public void enviarArquivo(PluginCall call) {
        String nome = call.getString("nome");
        String texto = call.getString("texto");
        String titulo = call.getString("titulo", "Guardar o arquivo");
        if (nome == null || !nome.matches("[A-Za-z0-9._-]{1,100}") || nome.startsWith(".") || texto == null) {
            call.reject("Arquivo inválido.");
            return;
        }
        try {
            File pasta = new File(getContext().getCacheDir(), PASTA_ENVIOS);
            if (!pasta.isDirectory() && !pasta.mkdirs()) throw new IOException("sem pasta no cache");
            limparEnviosAntigos(pasta);
            File arquivo = new File(pasta, nome);
            try (OutputStream saida = new FileOutputStream(arquivo)) {
                saida.write(texto.getBytes(StandardCharsets.UTF_8));
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", arquivo);
            Intent envio = new Intent(Intent.ACTION_SEND);
            envio.setType("application/octet-stream");
            envio.putExtra(Intent.EXTRA_STREAM, uri);
            envio.setClipData(ClipData.newRawUri(nome, uri));
            envio.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(Intent.createChooser(envio, titulo));
            call.resolve();
        } catch (IOException | IllegalArgumentException e) {
            call.reject("Não foi possível preparar o arquivo.", e);
        }
    }

    private static void limparEnviosAntigos(File pasta) {
        File[] arquivos = pasta.listFiles();
        if (arquivos == null) return;
        long limite = System.currentTimeMillis() - VALIDADE_ENVIO_MS;
        for (File f : arquivos) {
            if (f.lastModified() < limite && !f.delete()) f.deleteOnExit();
        }
    }

    @PluginMethod
    public void pegar(PluginCall call) {
        JSObject resposta = new JSObject();
        resposta.put("texto", pendente);
        pendente = null;
        call.resolve(resposta);
    }

    private static boolean vazio(String s) {
        return s == null || s.trim().isEmpty();
    }

    /** Assunto e texto (o navegador manda o título da página no assunto e o link no texto). */
    private static String textoDe(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return null;
        if (intent.getType() == null || !intent.getType().startsWith("text/")) return null;
        String texto = intent.getStringExtra(Intent.EXTRA_TEXT);
        String assunto = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        String junto;
        if (vazio(texto)) {
            junto = assunto;
        } else if (vazio(assunto) || texto.contains(assunto)) {
            junto = texto;
        } else {
            junto = assunto + " " + texto;
        }
        if (vazio(junto)) return null;
        junto = junto.trim();
        return junto.length() > MAX_TEXTO ? junto.substring(0, MAX_TEXTO) : junto;
    }
}
