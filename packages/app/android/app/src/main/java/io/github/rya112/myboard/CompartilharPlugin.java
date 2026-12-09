package io.github.rya112.myboard;

import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Recebe texto do "Compartilhar" de outros apps (ACTION_SEND, text/plain) e entrega
 * para a captura (src/compartilhar.ts). Nada é gravado aqui: a pessoa ainda confirma.
 */
@CapacitorPlugin(name = "Compartilhar")
public class CompartilharPlugin extends Plugin {

    /** Limite de texto aceito de uma vez; a captura corta de novo do lado web. */
    private static final int MAX_TEXTO = 1000;

    /** Texto que abriu o app, esperando a tela pedir. */
    private String pendente;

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
