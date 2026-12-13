package org.abyan.correspondence

import androidx.compose.animation.Crossfade
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay

internal val Milk = Color(0xfff3fcff)
internal val Accent = Color(0xffc6f0a7)
private val panelShape = RoundedCornerShape(22.dp)
@Composable internal fun Landscape(rotate:Boolean) {
    val scenes=listOf(R.drawable.abyan_road,R.drawable.abyan_fortresses,R.drawable.abyan_alqarah)
    var scene by remember { mutableIntStateOf(0) }
    LaunchedEffect(rotate){if(rotate)while(true){delay(12000);scene=(scene+1)%scenes.size}}
    Box(Modifier.fillMaxSize()){
        Crossfade(scene,label="مشاهد أبين"){Image(painterResource(scenes[it]),null,Modifier.fillMaxSize(),contentScale=ContentScale.Crop)}
        Spacer(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color(0x88305054),Color(0x65132f32),Color(0xcd06272b)))))
    }
}
@Composable internal fun GlassPanel(modifier:Modifier=Modifier, click:(()->Unit)?=null, content:@Composable ColumnScope.()->Unit){
    val surface=modifier.fillMaxWidth().clip(panelShape)
        .background(Brush.linearGradient(listOf(Color(0xb3265154),Color(0x9914373a))))
        .border(1.dp,Color(0x64d2f7fd),panelShape)
    Column((if(click==null)surface else surface.clickable(onClick=click)).padding(18.dp),verticalArrangement=Arrangement.spacedBy(8.dp),content=content)
}
@Composable internal fun GlassButton(label:String,modifier:Modifier=Modifier,primary:Boolean=false,action:()->Unit){
    Surface(onClick=action,modifier=modifier,shape=RoundedCornerShape(14.dp),
        color=if(primary)Accent else Color(0xc02a5355),contentColor=if(primary)Color(0xff113c3f) else Milk,
        border=BorderStroke(1.dp,Color(0x69d2f7fd))){
        Box(Modifier.defaultMinSize(minHeight=48.dp).padding(horizontal=12.dp, vertical=8.dp),contentAlignment=Alignment.Center){
            Text(label,style=MaterialTheme.typography.labelLarge,fontWeight=FontWeight.Bold)
        }
    }
}
