package org.abyan.correspondence

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

@Composable internal fun LetterCard(title: String, reference: String, office: String, date: String,
                                    status: String, open: () -> Unit) {
    OutlinedCard(onClick = open, modifier = Modifier.fillMaxWidth(), shape = MaterialTheme.shapes.medium) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(listOf(office, "\u2066$date\u2069").joinToString(" · "), style = MaterialTheme.typography.bodySmall)
            Text("\u2066$reference\u2069 · $status", color = MaterialTheme.colorScheme.primary)
        }
    }
}
