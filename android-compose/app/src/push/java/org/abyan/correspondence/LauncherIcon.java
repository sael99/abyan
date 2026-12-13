package org.abyan.correspondence;
import android.content.ComponentName;
import android.content.pm.PackageManager;
import com.google.firebase.remoteconfig.FirebaseRemoteConfig;
final class LauncherIcon {
    static void apply(android.content.Context ctx, FirebaseRemoteConfig config) {
        String variant = config.getString("launcher_icon");
        String selected = "gold".equals(variant) ? ".Gold" : "mint".equals(variant) ? ".Mint" : ".Standard";
        setLauncherEnabled(ctx, selected, true);
        for (String alias : new String[]{".Standard", ".Gold", ".Mint"}) {
            if (!alias.equals(selected)) setLauncherEnabled(ctx, alias, false);
        }
    }
    private static void setLauncherEnabled(android.content.Context ctx, String alias, boolean enabled) {
        ComponentName component = new ComponentName(ctx, ctx.getPackageName() + alias);
        PackageManager pm = ctx.getPackageManager();
        int state = enabled ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
        if (pm.getComponentEnabledSetting(component) != state)
            pm.setComponentEnabledSetting(component, state, PackageManager.DONT_KILL_APP);
    }
}