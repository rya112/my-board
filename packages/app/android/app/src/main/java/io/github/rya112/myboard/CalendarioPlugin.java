package io.github.rya112.myboard;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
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

/**
 * Agenda (#11): lê os calendários e os eventos do próprio Android, sem mudar nada. Só pede
 * READ_CALENDAR, e só quando a pessoa liga a agenda; o resto do app funciona sem ela. Nada
 * daqui sai do aparelho: os eventos vão para a tela e para o resumo da manhã, e não são gravados.
 *
 * O pedido e a consulta da permissão são os do próprio Capacitor (requestPermissions e
 * checkPermissions, com o apelido "calendario").
 */
@CapacitorPlugin(
    name = "Calendario",
    permissions = { @Permission(alias = CalendarioPlugin.PERMISSAO, strings = { Manifest.permission.READ_CALENDAR }) }
)
public class CalendarioPlugin extends Plugin {

    static final String PERMISSAO = "calendario";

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

    private static String texto(Cursor c, int coluna) {
        String valor = c.getString(coluna);
        return valor == null ? "" : valor;
    }
}
