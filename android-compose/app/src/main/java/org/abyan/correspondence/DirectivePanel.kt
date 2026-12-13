package org.abyan.correspondence

import androidx.compose.material3.*
import androidx.compose.runtime.*
import org.json.JSONObject

@Composable internal fun DirectivePanel(letter:JSONObject,user:JSONObject,busy:Boolean,submit:(JSONObject)->Unit){
    val types=mapOf("implement" to "للتنفيذ بموجبه","inform" to "للإفادة والاطلاع","study" to "للدراسة وإبداء الرأي","archive" to "للحفظ في الأرشيف")
    val directives=letter.optJSONArray("directives").records()
    Text("التأشيرات والتوجيهات الإدارية · "+directives.size)
    directives.forEach{entry->
        Text(types[entry.optString("directiveType")].orEmpty()+" · "+entry.optString("targetDepartment"))
        Text(entry.optString("notes"))
        Text(entry.optString("authorName")+" · "+letterTime(entry.optString("createdAt")))
    }
    if(letter.optString("status")!="sent" || user.optString("role") !in setOf("clerk","manager"))return
    key(letter.optString("id"),directives.size){
        var editing by remember {mutableStateOf(false)}
        var kind by remember {mutableStateOf("implement")}
        var department by remember {mutableStateOf("")}
        var notes by remember {mutableStateOf("")}
        TextButton(enabled=!busy,onClick={editing=!editing}){Text(if(editing)"إلغاء" else "إضافة تأشيرة توجيهية")}
        if(editing){
            StaffChoice("نوع التأشيرة",kind,types.toList()){kind=it}
            OutlinedTextField(department,{department=it},enabled=!busy,singleLine=true,label={Text("القسم أو الإدارة الموجه إليها")},placeholder={Text("الإدارة المختصة")})
            OutlinedTextField(notes,{notes=it},enabled=!busy,minLines=3,label={Text("نص التوجيه")})
            Button(enabled=!busy && notes.isNotBlank(),onClick={
                submit(JSONObject().put("directiveType",kind).put("targetDepartment",department.trim().ifEmpty{"الإدارة المختصة"}).put("notes",notes.trim()))
            }){Text("حفظ التأشيرة والتوجيه")}
        }
    }
}
