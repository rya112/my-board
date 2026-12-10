package io.github.rya112.myboard;

import android.Manifest;
import android.content.ContentProviderOperation;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.util.ArrayList;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Agenda (#11): lê os calendários e os eventos do próprio Android. Só pede READ_CALENDAR, e
 * só quando a pessoa liga a agenda; o resto do app funciona sem ela. Nada daqui sai do
 * aparelho: os eventos vão para a tela e para o resumo da manhã, e não são gravados.
 *
 * Rotina (#12): o app cria um calendário "Rotina" numa conta local (que não sincroniza com a
 * nuvem) e escreve só nele. O Android não separa a permissão por calendário: quem garante que
 * nada fora do "Rotina" muda é este arquivo, porque toda escrita leva o id e a conta dele.
 * READ_CALENDAR e WRITE_CALENDAR são pedidas só quando a pessoa liga a rotina.
 *
 * O pedido e a consulta das permissões são os do próprio Capacitor (requestPermissions e
 * checkPermissions, com os apelidos "calendario" e "rotina").
 */
@CapacitorPlugin(
    name = "Calendario",
    permissions = {
        @Permission(alias = CalendarioPlugin.PERMISSAO, strings = { Manifest.permission.READ_CALENDAR }),
        @Permission(
            alias = CalendarioPlugin.PERMISSAO_ROTINA,
            strings = { Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR }
        ),
    }
)
public class CalendarioPlugin extends Plugin {

    static final String PERMISSAO = "calendario";
    static final String PERMISSAO_ROTINA = "rotina";

    /** A conta local dona do calendário "Rotina"; o nome interno não muda com a tradução. */
    private static final String CONTA_ROTINA = "My Board";
    private static final String NOME_ROTINA = "myboard-rotina";
    private static final int COR_ROTINA = 0xFF6A4FBF;

    /** Uma consulta não deve trazer mais que isso (a janela do app é de duas semanas). */
    private static final int LIMITE_EVENTOS = 2000;

    private boolean semPermissao(PluginCall call) {
        if (getPermissionState(PERMISSAO) == PermissionState.GRANTED) return false;
        call.reject("Sem permissão para ler a agenda.", "SEM_PERMISSAO");
        return true;
    }

    @PluginMethod
    public void calendarios(PluginCall call) {
        if (semPermissao(call)) return;
        String[] colunas = {
            CalendarContract.Calendars._ID,
            CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
            CalendarContract.Calendars.ACCOUNT_NAME,
            CalendarContract.Calendars.CALENDAR_COLOR,
        };
        JSArray lista = new JSArray();
        ContentResolver resolver = getContext().getContentResolver();
        try (Cursor c = resolver.query(CalendarContract.Calendars.CONTENT_URI, colunas, null, null, CalendarContract.Calendars._ID)) {
            while (c != null && c.moveToNext()) {
                JSObject calendario = new JSObject();
                calendario.put("id", Long.toString(c.getLong(0)));
                calendario.put("nome", texto(c, 1));
                calendario.put("conta", texto(c, 2));
                calendario.put("cor", String.format("#%06X", c.getInt(3) & 0xFFFFFF));
                lista.put(calendario);
            }
        } catch (SecurityException e) {
            call.reject("Sem permissão para ler a agenda.", "SEM_PERMISSAO");
            return;
        }
        JSObject resposta = new JSObject();
        resposta.put("calendarios", lista);
        call.resolve(resposta);
    }

    /**
     * As ocorrências entre `de` e `ate` (milissegundos), com as recorrentes já expandidas pelo
     * Android. Fora: canceladas e as que a própria pessoa recusou.
     */
    @PluginMethod
    public void eventos(PluginCall call) {
        if (semPermissao(call)) return;
        Long de = call.getLong("de");
        Long ate = call.getLong("ate");
        if (de == null || ate == null || ate <= de) {
            call.reject("Janela inválida.");
            return;
        }
        Uri.Builder uri = CalendarContract.Instances.CONTENT_URI.buildUpon();
        ContentUris.appendId(uri, de);
        ContentUris.appendId(uri, ate);
        String[] colunas = {
            CalendarContract.Instances._ID,
            CalendarContract.Instances.TITLE,
            CalendarContract.Instances.BEGIN,
            CalendarContract.Instances.END,
            CalendarContract.Instances.ALL_DAY,
            CalendarContract.Instances.CALENDAR_ID,
        };
        String filtro =
            "(" + CalendarContract.Instances.STATUS + " IS NULL OR " + CalendarContract.Instances.STATUS + " != ?)" +
            " AND (" + CalendarContract.Instances.SELF_ATTENDEE_STATUS + " IS NULL OR " +
            CalendarContract.Instances.SELF_ATTENDEE_STATUS + " != ?)";
        String[] valores = {
            Integer.toString(CalendarContract.Events.STATUS_CANCELED),
            Integer.toString(CalendarContract.Attendees.ATTENDEE_STATUS_DECLINED),
        };
        JSArray lista = new JSArray();
        ContentResolver resolver = getContext().getContentResolver();
        try (Cursor c = resolver.query(uri.build(), colunas, filtro, valores, CalendarContract.Instances.BEGIN)) {
            while (c != null && c.moveToNext() && lista.length() < LIMITE_EVENTOS) {
                JSObject evento = new JSObject();
                evento.put("id", Long.toString(c.getLong(0)));
                evento.put("titulo", texto(c, 1));
                evento.put("inicio", c.getLong(2));
                evento.put("fim", c.getLong(3));
                evento.put("diaInteiro", c.getInt(4) == 1);
                evento.put("calendario", Long.toString(c.getLong(5)));
                lista.put(evento);
            }
        } catch (SecurityException e) {
            call.reject("Sem permissão para ler a agenda.", "SEM_PERMISSAO");
            return;
        }
        JSObject resposta = new JSObject();
        resposta.put("eventos", lista);
        call.resolve(resposta);
    }

    // --- Rotina ---

    private boolean semPermissaoRotina(PluginCall call) {
        if (getPermissionState(PERMISSAO_ROTINA) == PermissionState.GRANTED) return false;
        call.reject("Sem permissão para escrever na agenda.", "SEM_PERMISSAO");
        return true;
    }

    /** Como dono da conta local: só assim o provedor deixa criar calendário e apagar de vez. */
    private static Uri comoDono(Uri uri) {
        return uri
            .buildUpon()
            .appendQueryParameter(CalendarContract.CALLER_IS_SYNCADAPTER, "true")
            .appendQueryParameter(CalendarContract.Calendars.ACCOUNT_NAME, CONTA_ROTINA)
            .appendQueryParameter(CalendarContract.Calendars.ACCOUNT_TYPE, CalendarContract.ACCOUNT_TYPE_LOCAL)
            .build();
    }

    /** O id do calendário "Rotina", ou -1 se não existe. */
    private long idDaRotina(ContentResolver resolver) {
        String[] colunas = { CalendarContract.Calendars._ID };
        String filtro =
            CalendarContract.Calendars.ACCOUNT_NAME + " = ? AND " +
            CalendarContract.Calendars.ACCOUNT_TYPE + " = ? AND " +
            CalendarContract.Calendars.NAME + " = ?";
        String[] valores = { CONTA_ROTINA, CalendarContract.ACCOUNT_TYPE_LOCAL, NOME_ROTINA };
        try (Cursor c = resolver.query(CalendarContract.Calendars.CONTENT_URI, colunas, filtro, valores, null)) {
            return c != null && c.moveToFirst() ? c.getLong(0) : -1;
        }
    }

    /** Cria o calendário "Rotina" se ainda não existe. Para os outros apps, ele é só leitura. */
    @PluginMethod
    public void prepararRotina(PluginCall call) {
        if (semPermissaoRotina(call)) return;
        ContentResolver resolver = getContext().getContentResolver();
        try {
            long id = idDaRotina(resolver);
            if (id < 0) {
                ContentValues v = new ContentValues();
                v.put(CalendarContract.Calendars.ACCOUNT_NAME, CONTA_ROTINA);
                v.put(CalendarContract.Calendars.ACCOUNT_TYPE, CalendarContract.ACCOUNT_TYPE_LOCAL);
                v.put(CalendarContract.Calendars.NAME, NOME_ROTINA);
                v.put(CalendarContract.Calendars.CALENDAR_DISPLAY_NAME, "Rotina");
                v.put(CalendarContract.Calendars.CALENDAR_COLOR, COR_ROTINA);
                v.put(CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL, CalendarContract.Calendars.CAL_ACCESS_READ);
                v.put(CalendarContract.Calendars.OWNER_ACCOUNT, CONTA_ROTINA);
                v.put(CalendarContract.Calendars.VISIBLE, 1);
                v.put(CalendarContract.Calendars.SYNC_EVENTS, 1);
                v.put(CalendarContract.Calendars.CALENDAR_TIME_ZONE, call.getString("fuso", "UTC"));
                Uri criado = resolver.insert(comoDono(CalendarContract.Calendars.CONTENT_URI), v);
                if (criado == null) {
                    call.reject("O Android não criou o calendário Rotina.");
                    return;
                }
                id = ContentUris.parseId(criado);
            }
            JSObject resposta = new JSObject();
            resposta.put("id", Long.toString(id));
            call.resolve(resposta);
        } catch (SecurityException e) {
            call.reject("Sem permissão para escrever na agenda.", "SEM_PERMISSAO");
        }
    }

    /** Os eventos do "Rotina" que começam em `de` ou depois (os passados ficam como estão). */
    @PluginMethod
    public void eventosRotina(PluginCall call) {
        if (semPermissaoRotina(call)) return;
        Long de = call.getLong("de");
        if (de == null) {
            call.reject("Falta o início.");
            return;
        }
        ContentResolver resolver = getContext().getContentResolver();
        JSArray lista = new JSArray();
        try {
            long id = idDaRotina(resolver);
            if (id >= 0) {
                String[] colunas = {
                    CalendarContract.Events._ID,
                    CalendarContract.Events.TITLE,
                    CalendarContract.Events.DTSTART,
                    CalendarContract.Events.DTEND,
                };
                String filtro =
                    CalendarContract.Events.CALENDAR_ID + " = ? AND " +
                    CalendarContract.Events.DTSTART + " >= ? AND " +
                    CalendarContract.Events.DELETED + " = 0";
                String[] valores = { Long.toString(id), Long.toString(de) };
                try (Cursor c = resolver.query(CalendarContract.Events.CONTENT_URI, colunas, filtro, valores, null)) {
                    while (c != null && c.moveToNext()) {
                        JSObject evento = new JSObject();
                        evento.put("id", Long.toString(c.getLong(0)));
                        evento.put("titulo", texto(c, 1));
                        evento.put("inicio", c.getLong(2));
                        evento.put("fim", c.getLong(3));
                        lista.put(evento);
                    }
                }
            }
        } catch (SecurityException e) {
            call.reject("Sem permissão para escrever na agenda.", "SEM_PERMISSAO");
            return;
        }
        JSObject resposta = new JSObject();
        resposta.put("eventos", lista);
        call.resolve(resposta);
    }

    /**
     * Apaga e cria eventos no "Rotina", numa operação só. Um id de outro calendário não apaga
     * nada: o filtro exige o calendário da rotina.
     */
    @PluginMethod
    public void aplicarRotina(PluginCall call) {
        if (semPermissaoRotina(call)) return;
        JSONArray apagar = call.getArray("apagar", new JSArray());
        JSONArray inserir = call.getArray("inserir", new JSArray());
        String fuso = call.getString("fuso", "UTC");
        ContentResolver resolver = getContext().getContentResolver();
        try {
            long id = idDaRotina(resolver);
            if (id < 0) {
                call.reject("O calendário Rotina não existe.");
                return;
            }
            String daRotina = CalendarContract.Events._ID + " = ? AND " + CalendarContract.Events.CALENDAR_ID + " = ?";
            ArrayList<ContentProviderOperation> ops = new ArrayList<>();
            for (int i = 0; i < apagar.length(); i++) {
                ops.add(
                    ContentProviderOperation.newDelete(comoDono(CalendarContract.Events.CONTENT_URI))
                        .withSelection(daRotina, new String[] { apagar.getString(i), Long.toString(id) })
                        .build()
                );
            }
            for (int i = 0; i < inserir.length(); i++) {
                JSONObject e = inserir.getJSONObject(i);
                ops.add(
                    ContentProviderOperation.newInsert(comoDono(CalendarContract.Events.CONTENT_URI))
                        .withValue(CalendarContract.Events.CALENDAR_ID, id)
                        .withValue(CalendarContract.Events.TITLE, e.getString("titulo"))
                        .withValue(CalendarContract.Events.DTSTART, e.getLong("inicio"))
                        .withValue(CalendarContract.Events.DTEND, e.getLong("fim"))
                        .withValue(CalendarContract.Events.EVENT_TIMEZONE, fuso)
                        .withValue(CalendarContract.Events.AVAILABILITY, CalendarContract.Events.AVAILABILITY_BUSY)
                        .withValue(CalendarContract.Events.HAS_ALARM, 0)
                        .build()
                );
            }
            if (!ops.isEmpty()) resolver.applyBatch(CalendarContract.AUTHORITY, ops);
            JSObject resposta = new JSObject();
            resposta.put("apagados", apagar.length());
            resposta.put("criados", inserir.length());
            call.resolve(resposta);
        } catch (SecurityException e) {
            call.reject("Sem permissão para escrever na agenda.", "SEM_PERMISSAO");
        } catch (JSONException e) {
            call.reject("Pedido inválido.");
        } catch (Exception e) {
            call.reject("O Android não gravou a rotina: " + e.getMessage());
        }
    }

    /** Desligar a rotina: o calendário "Rotina" sai do aparelho, com todos os eventos dele. */
    @PluginMethod
    public void apagarRotina(PluginCall call) {
        if (semPermissaoRotina(call)) return;
        ContentResolver resolver = getContext().getContentResolver();
        try {
            long id = idDaRotina(resolver);
            if (id >= 0) resolver.delete(ContentUris.withAppendedId(comoDono(CalendarContract.Calendars.CONTENT_URI), id), null, null);
            call.resolve();
        } catch (SecurityException e) {
            call.reject("Sem permissão para escrever na agenda.", "SEM_PERMISSAO");
        }
    }

    private static String texto(Cursor c, int coluna) {
        String valor = c.getString(coluna);
        return valor == null ? "" : valor;
    }
}
