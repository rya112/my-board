package io.github.rya112.myboard;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationClient;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Scope;
import com.google.android.gms.tasks.Task;
import com.google.android.gms.tasks.Tasks;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import javax.net.ssl.HttpsURLConnection;

/**
 * Reads the tasks from Google Tasks. The login is Android's own (AuthorizationClient from
 * Google Play Services), which keeps and renews the token; the app never sees the password
 * and does not store the token.
 *
 * - The only permission requested is tasks.readonly: a task cannot be changed even by mistake.
 * - The addresses are fixed and there is only GET, except for removing the access (POST to
 *   oauth2.googleapis.com).
 * - The token does not show up in logs or reach the web side, which only gets the responses.
 */
@CapacitorPlugin(name = "GoogleTasks")
public class GoogleTasksPlugin extends Plugin {

    private static final Scope SCOPE = new Scope("https://www.googleapis.com/auth/tasks.readonly");
    private static final String TASK_LISTS_URL = "https://tasks.googleapis.com/tasks/v1/users/@me/lists";
    private static final String TASKS_URL = "https://tasks.googleapis.com/tasks/v1/lists";
    private static final String REVOKE_URL = "https://oauth2.googleapis.com/revoke";
    private static final int MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
    private static final int CONNECT_TIMEOUT_MS = 10_000;
    private static final int READ_TIMEOUT_MS = 30_000;

    /** Keeps the requests from holding up the other plugins' queue. */
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private ActivityResultLauncher<IntentSenderRequest> googleScreen;
    private PluginCall pendingConnect;

    /** A failure with the code the web side understands (src/google.ts). */
    private static final class GoogleFailure extends Exception {

        final String code;

        GoogleFailure(String code) {
            super(code);
            this.code = code;
        }
    }

    @Override
    public void load() {
        googleScreen = bridge.registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(),
            this::onGoogleScreenResult
        );
    }

    private AuthorizationClient client() {
        return Identity.getAuthorizationClient(getContext());
    }

    private static AuthorizationRequest authorizationRequest() {
        return AuthorizationRequest.builder().setRequestedScopes(Collections.singletonList(SCOPE)).build();
    }

    /** Asks for the read permission; opens Google's screen if it has not been given yet. */
    @PluginMethod
    public void connect(PluginCall call) {
        Identity.getAuthorizationClient(getActivity())
            .authorize(authorizationRequest())
            .addOnSuccessListener(getActivity(), result -> {
                PendingIntent screen = result.getPendingIntent();
                if (!result.hasResolution() || screen == null) {
                    finishConnect(call, result);
                    return;
                }
                if (pendingConnect != null) reject(pendingConnect, "CANCELLED");
                pendingConnect = call;
                googleScreen.launch(new IntentSenderRequest.Builder(screen.getIntentSender()).build());
            })
            .addOnFailureListener(getActivity(), e -> reject(call, codeOf(e)));
    }

    private void onGoogleScreenResult(ActivityResult activityResult) {
        PluginCall call = pendingConnect;
        pendingConnect = null;
        // Android may have closed the app while Google's screen was open: the person taps again.
        if (call == null) return;
        Intent data = activityResult.getData();
        try {
            if (data == null) throw new GoogleFailure("CANCELLED");
            finishConnect(call, client().getAuthorizationResultFromIntent(data));
        } catch (ApiException e) {
            String code = codeOf(e);
            reject(call, activityResult.getResultCode() != Activity.RESULT_OK && code.equals("FAILED") ? "CANCELLED" : code);
        } catch (GoogleFailure e) {
            reject(call, e.code);
        }
    }

    private static void finishConnect(PluginCall call, AuthorizationResult result) {
        if (result.getAccessToken() != null && result.getGrantedScopes().contains(SCOPE.getScopeUri())) call.resolve();
        else reject(call, "CANCELLED");
    }

    /** The account's task lists, one page at a time. */
    @PluginMethod
    public void taskLists(PluginCall call) {
        read(call, Uri.parse(TASK_LISTS_URL).buildUpon().appendQueryParameter("maxResults", "100"));
    }

    /** The open tasks of one list, one page at a time. */
    @PluginMethod
    public void tasks(PluginCall call) {
        String listId = call.getString("listId");
        if (listId == null || listId.isEmpty()) {
            call.reject("Missing listId.");
            return;
        }
        read(
            call,
            Uri.parse(TASKS_URL)
                .buildUpon()
                .appendPath(listId)
                .appendPath("tasks")
                .appendQueryParameter("maxResults", "100")
                .appendQueryParameter("showCompleted", "false")
                // Those assigned to the person in Docs and Chat, which Google's app also shows.
                .appendQueryParameter("showAssigned", "true")
        );
    }

    private void read(PluginCall call, Uri.Builder address) {
        String pageToken = call.getString("pageToken");
        if (pageToken != null) address.appendQueryParameter("pageToken", pageToken);
        String url = address.build().toString();
        network.execute(() -> {
            try {
                String token = accessToken();
                JSObject response = request(url, token, null);
                if (response.getInteger("status", 0) == 401) {
                    // The token Android kept has expired or was refused: drop it and try a new one.
                    await(client().clearToken(ClearTokenRequest.builder().setToken(token).build()));
                    response = request(url, accessToken(), null);
                }
                call.resolve(response);
            } catch (GoogleFailure e) {
                reject(call, e.code);
            }
        });
    }

    /** Removes the app's access from the Google account and forgets the token. */
    @PluginMethod
    public void disconnect(PluginCall call) {
        network.execute(() -> {
            boolean revoked = false;
            try {
                String token = accessToken();
                revoked = request(REVOKE_URL, null, "token=" + Uri.encode(token)).getInteger("status", 0) == 200;
                await(client().clearToken(ClearTokenRequest.builder().setToken(token).build()));
            } catch (GoogleFailure e) {
                // Without permission, the access is already gone; for other failures, the screen explains how to remove it.
                if (e.code.equals("RECONNECT")) revoked = true;
            }
            JSObject result = new JSObject();
            result.put("revoked", revoked);
            call.resolve(result);
        });
    }

    /** A read token, without opening any screen. */
    private String accessToken() throws GoogleFailure {
        AuthorizationResult result = await(client().authorize(authorizationRequest()));
        if (result.hasResolution() || result.getAccessToken() == null) throw new GoogleFailure("RECONNECT");
        return result.getAccessToken();
    }

    private static <T> T await(Task<T> task) throws GoogleFailure {
        try {
            return Tasks.await(task, READ_TIMEOUT_MS, TimeUnit.MILLISECONDS);
        } catch (ExecutionException e) {
            throw new GoogleFailure(codeOf(e.getCause()));
        } catch (TimeoutException e) {
            throw new GoogleFailure("OFFLINE");
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new GoogleFailure("FAILED");
        }
    }

    private static String codeOf(Throwable e) {
        if (!(e instanceof ApiException)) return "FAILED";
        switch (((ApiException) e).getStatusCode()) {
            case CommonStatusCodes.NETWORK_ERROR:
            case CommonStatusCodes.TIMEOUT:
                return "OFFLINE";
            case CommonStatusCodes.DEVELOPER_ERROR:
                return "NOT_REGISTERED";
            case CommonStatusCodes.CANCELED:
                return "CANCELLED";
            case CommonStatusCodes.SIGN_IN_REQUIRED:
                return "RECONNECT";
            default:
                return "FAILED";
        }
    }

    private static void reject(PluginCall call, String code) {
        call.reject("Google: " + code, code);
    }

    /** GET, or POST if there is a `form`. Status 0: offline. */
    private static JSObject request(String url, String token, String form) {
        JSObject response = new JSObject();
        HttpsURLConnection connection = null;
        try {
            connection = (HttpsURLConnection) new URL(url).openConnection();
            connection.setConnectTimeout(CONNECT_TIMEOUT_MS);
            connection.setReadTimeout(READ_TIMEOUT_MS);
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            if (token != null) connection.setRequestProperty("authorization", "Bearer " + token);
            if (form != null) {
                connection.setRequestMethod("POST");
                connection.setDoOutput(true);
                connection.setRequestProperty("content-type", "application/x-www-form-urlencoded");
                try (OutputStream out = connection.getOutputStream()) {
                    out.write(form.getBytes(StandardCharsets.UTF_8));
                }
            }
            int status = connection.getResponseCode();
            InputStream in = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
            response.put("body", in == null ? "" : readUpTo(in, MAX_RESPONSE_BYTES));
            response.put("status", status);
        } catch (IOException e) {
            response.put("body", "");
            response.put("status", 0);
        } finally {
            if (connection != null) connection.disconnect();
        }
        return response;
    }

    private static String readUpTo(InputStream source, int limit) throws IOException {
        try (InputStream in = source) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int count;
            while ((count = in.read(buffer)) != -1) {
                if (out.size() + count > limit) throw new IOException("response too large");
                out.write(buffer, 0, count);
            }
            return out.toString("UTF-8");
        }
    }

    @Override
    protected void handleOnDestroy() {
        network.shutdownNow();
        super.handleOnDestroy();
    }
}
