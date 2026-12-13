package org.abyan.correspondence

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import java.net.HttpURLConnection
import java.net.URL

internal const val ORIGIN = "https://188.245.14.17"
internal fun connection(path: String): HttpURLConnection =
    (URL(ORIGIN + path).openConnection() as HttpURLConnection).apply {
        connectTimeout = 10000
        readTimeout = 20000
        instanceFollowRedirects = false
    }

private val colors = darkColorScheme(
    primary = Accent, onPrimary = Color(0xff113c3f), secondary = Accent,
    background = Color(0xff123539), surface = Color(0xff163a3e), onSurface = Milk,
    onSurfaceVariant = Color(0xffd0e4e3), outline = Color(0xff89a9ab),
    surfaceContainer = Color(0xff20474a), surfaceContainerHigh = Color(0xff264e51)
)
@Composable internal fun AbyanTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = colors, shapes = Shapes(large = RoundedCornerShape(22.dp),
        extraLarge = RoundedCornerShape(22.dp))) {
        androidx.compose.runtime.CompositionLocalProvider(LocalContentColor provides Milk, content = content)
    }
}
