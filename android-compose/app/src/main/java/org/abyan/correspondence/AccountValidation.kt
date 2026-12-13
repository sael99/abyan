package org.abyan.correspondence

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

private val aden = ZoneId.of("Asia/Aden")

internal fun delegationExpiry(input: String, now: Instant = Instant.now()): String? {
    val date = input.trim().map { it.digitToIntOrNull()?.digitToChar() ?: it }.joinToString("")
    if (!date.matches(Regex("[0-9]{4}-[0-9]{2}-[0-9]{2}"))) return null
    val day = runCatching { LocalDate.parse(date) }.getOrNull() ?: return null
    val end = day.plusDays(1).atStartOfDay(aden).toInstant().minusMillis(1)
    return end.takeIf { it.isAfter(now) }?.toString()
}

internal fun delegationDay(expiry: String): String = runCatching {
    Instant.parse(expiry).atZone(aden).toLocalDate().toString()
}.getOrDefault("تاريخ غير متاح")

internal fun validReset(reason: String, password: String, confirmation: String): Boolean =
    reason.isNotBlank() && reason.length <= 1000 && password.isNotBlank() &&
        password.length in 12..128 && password == confirmation

internal fun retentionDays(text: String): Int? =
    text.trim().toIntOrNull()?.takeIf { it in 1..36500 }
