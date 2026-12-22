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
 * Calendar (#11): reads the calendars and events of Android itself. It only asks for
 * READ_CALENDAR, and only when the person turns the calendar on; the rest of the app works
 * without it. Nothing here leaves the device: events go to the screen and to the morning
 * summary, and are not stored.
 *
 * Requesting and checking the permission are Capacitor's own (requestPermissions and
 * checkPermissions, with the alias "calendar").
 */
@CapacitorPlugin(
    name = "Calendar",
    permissions = {
        @Permission(alias = CalendarPlugin.PERMISSION_ALIAS, strings = { Manifest.permission.READ_CALENDAR }),
    }
)
public class CalendarPlugin extends Plugin {

    static final String PERMISSION_ALIAS = "calendar";

    /** One query should not return more than this (the app's window is two weeks). */
    private static final int MAX_EVENTS = 2000;

    private static void rejectNoPermission(PluginCall call) {
        call.reject("No permission to read the calendar.", "NO_PERMISSION");
    }

    private boolean hasReadPermission() {
        return getPermissionState(PERMISSION_ALIAS) == PermissionState.GRANTED;
    }

    @PluginMethod
    public void calendars(PluginCall call) {
        if (!hasReadPermission()) {
            rejectNoPermission(call);
            return;
        }
        String[] columns = {
            CalendarContract.Calendars._ID,
            CalendarContract.Calendars.CALENDAR_DISPLAY_NAME,
            CalendarContract.Calendars.ACCOUNT_NAME,
            CalendarContract.Calendars.CALENDAR_COLOR,
        };
        JSArray calendars = new JSArray();
        ContentResolver resolver = getContext().getContentResolver();
        try (Cursor c = resolver.query(CalendarContract.Calendars.CONTENT_URI, columns, null, null, CalendarContract.Calendars._ID)) {
            while (c != null && c.moveToNext()) {
                JSObject calendar = new JSObject();
                calendar.put("id", Long.toString(c.getLong(0)));
                calendar.put("name", text(c, 1));
                calendar.put("account", text(c, 2));
                calendar.put("color", String.format("#%06X", c.getInt(3) & 0xFFFFFF));
                calendars.put(calendar);
            }
        } catch (SecurityException e) {
            rejectNoPermission(call);
            return;
        }
        JSObject result = new JSObject();
        result.put("calendars", calendars);
        call.resolve(result);
    }

    /**
     * The occurrences between `from` and `to` (milliseconds), with recurring events already
     * expanded by Android. Left out: cancelled ones and those the person declined.
     */
    @PluginMethod
    public void events(PluginCall call) {
        if (!hasReadPermission()) {
            rejectNoPermission(call);
            return;
        }
        Long from = call.getLong("from");
        Long to = call.getLong("to");
        if (from == null || to == null || to <= from) {
            call.reject("Invalid window.");
            return;
        }
        Uri.Builder uri = CalendarContract.Instances.CONTENT_URI.buildUpon();
        ContentUris.appendId(uri, from);
        ContentUris.appendId(uri, to);
        String[] columns = {
            CalendarContract.Instances._ID,
            CalendarContract.Instances.TITLE,
            CalendarContract.Instances.BEGIN,
            CalendarContract.Instances.END,
            CalendarContract.Instances.ALL_DAY,
            CalendarContract.Instances.CALENDAR_ID,
        };
        String selection =
            "(" + CalendarContract.Instances.STATUS + " IS NULL OR " + CalendarContract.Instances.STATUS + " != ?)" +
            " AND (" + CalendarContract.Instances.SELF_ATTENDEE_STATUS + " IS NULL OR " +
            CalendarContract.Instances.SELF_ATTENDEE_STATUS + " != ?)";
        String[] selectionArgs = {
            Integer.toString(CalendarContract.Events.STATUS_CANCELED),
            Integer.toString(CalendarContract.Attendees.ATTENDEE_STATUS_DECLINED),
        };
        JSArray events = new JSArray();
        ContentResolver resolver = getContext().getContentResolver();
        try (Cursor c = resolver.query(uri.build(), columns, selection, selectionArgs, CalendarContract.Instances.BEGIN)) {
            while (c != null && c.moveToNext() && events.length() < MAX_EVENTS) {
                JSObject event = new JSObject();
                event.put("id", Long.toString(c.getLong(0)));
                event.put("title", text(c, 1));
                event.put("start", c.getLong(2));
                event.put("end", c.getLong(3));
                event.put("allDay", c.getInt(4) == 1);
                event.put("calendarId", Long.toString(c.getLong(5)));
                events.put(event);
            }
        } catch (SecurityException e) {
            rejectNoPermission(call);
            return;
        }
        JSObject result = new JSObject();
        result.put("events", events);
        call.resolve(result);
    }

    private static String text(Cursor c, int column) {
        String value = c.getString(column);
        return value == null ? "" : value;
    }
}
