package io.github.rya112.myboard;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Plugins próprios do app: registrados antes do super.onCreate, que cria a ponte.
        registerPlugin(CompartilharPlugin.class);
        registerPlugin(IaPlugin.class);
        registerPlugin(CalendarioPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
