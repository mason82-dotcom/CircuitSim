package io.github.mason82dotcom.circuitsim;
import android.content.Intent;
import android.webkit.WebView;
import android.content.pm.PackageManager;
import androidx.test.uiautomator.UiDevice;
import static androidx.test.espresso.Espresso.onView;
import static androidx.test.espresso.matcher.ViewMatchers.*;
import static androidx.test.espresso.assertion.ViewAssertions.matches;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class EngineSmokeTest {
    private String evaluate(MainActivity a,String js) throws Exception {
        CountDownLatch latch=new CountDownLatch(1);
        AtomicReference<String> result=new AtomicReference<>();
        a.runOnUiThread(()->a.web.evaluateJavascript(js,v->{result.set(v);latch.countDown();}));
        assertTrue("JS callback",latch.await(10,TimeUnit.SECONDS));
        return result.get();
    }
    private void waitTrue(MainActivity a,String js) throws Exception {
        long end=System.currentTimeMillis()+90000;
        while(System.currentTimeMillis()<end){
            if("true".equals(evaluate(a,js)))return;
            Thread.sleep(500);
        }
        fail("Timeout: "+js);
    }
    @Test public void packagedEngineAndDC() throws Exception {
        var instr=InstrumentationRegistry.getInstrumentation();
        var intent=new Intent(instr.getTargetContext(),MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        MainActivity a=(MainActivity)instr.startActivitySync(intent);
        try {
            onView(isAssignableFrom(WebView.class)).check(matches(isDisplayed()));
            String[] permissions=a.getPackageManager().getPackageInfo(a.getPackageName(),PackageManager.GET_PERMISSIONS).requestedPermissions;
            assertFalse("No INTERNET permission",permissions!=null && java.util.Arrays.asList(permissions).contains("android.permission.INTERNET"));
            waitTrue(a,"!document.querySelector('#run')?.disabled && !!document.querySelector('#frame')?.contentWindow.CircuitJS1");
            evaluate(a,"(()=>{const s=document.querySelector('#frame').contentWindow.CircuitJS1;fetch('./examples/dc-divider.txt').then(r=>r.text()).then(t=>s.importCircuit(t,false)).then(()=>s.setSimRunning(true));return true;})()");
            waitTrue(a,"(()=>{const s=document.querySelector('#frame').contentWindow.CircuitJS1;const a=s.getElements().filter(e=>e.getType()==='ResistorElm');return a.length===2&&a.every(e=>Math.abs(Math.abs(e.getVoltageDiff())-5)<.005)})()");
            // Exercise actual Android rotation while preserving the existing WebView/circuit.
            UiDevice device=UiDevice.getInstance(instr);
            try {
                device.setOrientationLeft();
                waitTrue(a,"(()=>{const s=document.querySelector('#frame')?.contentWindow.CircuitJS1;return !!s && s.getElements().filter(e=>e.getType()==='ResistorElm').length===2})()");
                device.setOrientationNatural();
                waitTrue(a,"!!document.querySelector('#frame')?.contentWindow.CircuitJS1");
            } finally { device.unfreezeRotation(); }
        } finally { a.runOnUiThread(a::finish); }
    }
}
