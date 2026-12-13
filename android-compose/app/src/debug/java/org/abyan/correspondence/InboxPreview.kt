package org.abyan.correspondence

import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.LayoutDirection

@Preview(locale = "ar", widthDp = 390, showBackground = true)
@Composable private fun InboxCardPreview() {
    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
        AbyanTheme { LetterCard("طلب مراجعة تقرير المكتب", "AB-2026-001", "مكتب المحافظة", "2026-12-07", "مرسلة") {} }
    }
}
