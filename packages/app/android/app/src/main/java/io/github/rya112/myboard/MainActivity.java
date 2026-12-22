package io.github.rya112.myboard;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // The app's own plugins: registered before super.onCreate, which creates the bridge.
        registerPlugin(CalendarPlugin.class);
        registerPlugin(GoogleTasksPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
