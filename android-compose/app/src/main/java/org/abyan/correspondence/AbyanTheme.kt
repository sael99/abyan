package org.abyan.correspondence

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Brush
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

internal val AbyanBackdrop = Brush.linearGradient(listOf(Color(0xff3a7488), Color(0xff0c292c), Color(0xff48775d)))
internal val AbyanPanel = Brush.linearGradient(listOf(Color(0xffedfafa), Color(0xffd0e9e3)))
private val colors = lightColorScheme(primary = Color(0xff145650), secondary = Color(0xff346b74),
    surface = Color(0xfff3fcff), onSurface = Color(0xff123d43), outline = Color(0xff779698))
@Composable internal fun AbyanTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = colors, shapes = Shapes(large = RoundedCornerShape(22.dp)), content = content)
}
