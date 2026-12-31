package io.github.mason82dotcom.circuitsim;
import android.content.Intent;
import android.content.ContentValues;
import android.net.Uri;
import android.provider.MediaStore;
import android.app.Activity;
import android.app.Instrumentation;
import androidx.test.espresso.intent.Intents;
import static androidx.test.espresso.intent.Intents.intending;
import static androidx.test.espresso.intent.Intents.intended;
import static androidx.test.espresso.intent.matcher.IntentMatchers.hasAction;
import java.nio.charset.StandardCharsets;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.ByteArrayOutputStream;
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
    // The WebView answers only once its renderer is free. Right after the emulator has booted the
    // first page load took about 14 s, so a single answer may take as long as a whole wait.
    private static final long WAIT_MS=90000;
    private static final String PROJECT="Android-AC-reference";
    private static final byte[] INVALID_UTF8={(byte)0xc3,0x28};
    /** Result of the script, or null if the WebView did not answer in time. */
    private String tryEvaluate(MainActivity a,String js,long timeoutMs) throws Exception {
        CountDownLatch latch=new CountDownLatch(1);
        AtomicReference<String> result=new AtomicReference<>();
        a.runOnUiThread(()->a.web.evaluateJavascript(js,v->{result.set(v);latch.countDown();}));
        return latch.await(timeoutMs,TimeUnit.MILLISECONDS)?result.get():null;
    }
    private String evaluate(MainActivity a,String js) throws Exception {
        String result=tryEvaluate(a,js,WAIT_MS);
        assertNotNull("JS callback",result);
        return result;
    }
    private void waitTrue(MainActivity a,String js) throws Exception {
        long end=System.currentTimeMillis()+WAIT_MS;
        while(System.currentTimeMillis()<end){
            if("true".equals(tryEvaluate(a,js,Math.max(1000,end-System.currentTimeMillis()))))return;
            Thread.sleep(500);
        }
        String snapshot=evaluate(a,"JSON.stringify(document.querySelector('#frame')?.contentWindow.CircuitJS1?.getElements().slice(0,20).map(e=>({type:e.getType(),posts:e.getPostCount(),v:e.getVoltageDiff(),i:e.getCurrent()})))");
        String circuit=evaluate(a,"document.querySelector('#frame')?.contentWindow.CircuitJS1?.exportCircuit().slice(0,4096)");
        android.util.Log.w("CircuitSimTest","Timeout engine snapshot: "+snapshot);
        fail("Timeout: "+js+"; UI: "+evaluate(a,"JSON.stringify({capture:document.querySelector('#capture-status')?.textContent,file:document.querySelector('#native-file-status')?.textContent,error:document.querySelector('#error')?.textContent,project:document.querySelector('#project-status')?.textContent,engine:document.querySelector('#status')?.textContent,time:document.querySelector('#frame')?.contentWindow.CircuitJS1?.getTime()})")+"; elements: "+snapshot+"; circuit: "+circuit);
    }
    // Removes the project this test saves, so a rerun on the same app data does not stop at the
    // native "overwrite?" confirmation. Other stored projects stay untouched.
    private void forgetTestProject(MainActivity a) throws Exception {
        assertEquals("Test project removed","true",evaluate(a,"(()=>{const k='circuitsim.projects.v1',raw=localStorage.getItem(k);if(raw===null)return true;const all=JSON.parse(raw),rest=all.filter(p=>p.name!=='"+PROJECT+"');if(rest.length!==all.length)localStorage.setItem(k,JSON.stringify(rest));return !JSON.parse(localStorage.getItem(k)).some(p=>p.name==='"+PROJECT+"');})()"));
    }
    // Removes the two-byte payload this test archives, so a rerun on the same app data is not
    // rejected as an already archived file. The archive is keyed by SHA-256; other entries stay.
    private void forgetTestOriginal(MainActivity a) throws Exception {
        StringBuilder hash=new StringBuilder();
        for(byte b:java.security.MessageDigest.getInstance("SHA-256").digest(INVALID_UTF8))hash.append(String.format("%02x",b));
        evaluate(a,"(()=>{window.__csTestForget='pending';const r=indexedDB.open('circuitsim-originals-v1',1);"
            +"r.onupgradeneeded=()=>r.result.createObjectStore('files',{keyPath:'hash'});"
            +"r.onsuccess=()=>{const db=r.result,tx=db.transaction('files','readwrite');tx.objectStore('files').delete('"+hash+"');"
            +"tx.oncomplete=()=>{db.close();window.__csTestForget='done'};tx.onabort=tx.onerror=()=>{db.close();window.__csTestForget='failed'}};"
            +"r.onerror=r.onblocked=()=>{window.__csTestForget='failed'};return true})()");
        waitTrue(a,"window.__csTestForget==='done'");
    }
    private MainActivity launch() {
        var instr=InstrumentationRegistry.getInstrumentation();
        var intent=new Intent(instr.getTargetContext(),MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return (MainActivity)instr.startActivitySync(intent);
    }
    private void ready(MainActivity a) throws Exception {
        waitTrue(a,"!document.querySelector('#run')?.disabled && !!document.querySelector('#frame')?.contentWindow.CircuitJS1");
    }
    private void loadExample(MainActivity a,String name,boolean running) throws Exception {
        assertTrue(name.equals("dc-divider")||name.equals("ac-rms"));
        evaluate(a,"(()=>{window.__csTestLoad='pending';const s=document.querySelector('#frame').contentWindow.CircuitJS1;s.setSimRunning(false);fetch('./examples/"+name+".txt').then(r=>{if(!r.ok)throw Error('fixture fetch');return r.text()}).then(t=>s.importCircuit(t,false)).then(()=>{s.setSimRunning("+running+");window.__csTestLoad='done';}).catch(e=>{window.__csTestLoad='error:'+String(e)});return true;})()");
        waitTrue(a,"window.__csTestLoad!=='pending'");
        assertEquals("Fixture import", "\"done\"",evaluate(a,"window.__csTestLoad"));
    }
    @Test public void nativeCatalogAndModelLibraryOffline() throws Exception {
        MainActivity a=launch();
        try {
            ready(a);
            loadExample(a,"dc-divider",false);
            ready(a);
            evaluate(a,"(()=>{const s=document.querySelector('#frame').contentWindow.CircuitJS1;s.setSimRunning(false);window.__catalogBefore=s.exportCircuit();window.__catalogAudit='pending';s.csAuditComponents().then(rows=>{const c=s.csCatalog(),m=s.csModels();window.__catalogEvidence={registered:c.registered.length,placeable:c.components.length,loaded:rows.filter(r=>r.loaded).length,models:m.map(g=>({tag:g.tag,count:g.models.length}))};window.__catalogAudit=rows.length===153&&rows.every(r=>r.loaded)&&c.registered.length===153&&c.components.length===150&&['ccm','dm','tm','mm','rlm','clm','plm'].every(t=>m.some(g=>g.tag===t))&&m.reduce((n,g)=>n+g.models.length,0)>=46?'PASS':'FAIL';}).catch(e=>{window.__catalogAudit='ERROR:'+String(e)});return true;})()");
            waitTrue(a,"window.__catalogAudit!=='pending'");
            android.util.Log.i("CircuitSimTest","Native offline catalog: "+evaluate(a,"JSON.stringify(window.__catalogEvidence)"));
            assertEquals("Native component registry", "\"PASS\"",evaluate(a,"window.__catalogAudit"));
            evaluate(a,"document.querySelector('#native-catalog-jump').click();document.querySelector('#native-catalog-refresh').click();true");
            waitTrue(a,"document.querySelector('#native-component-list').options.length===150");
            evaluate(a,"(()=>{const q=document.querySelector('#native-component-query');q.value='resistor';q.dispatchEvent(new Event('input'));return true;})()");
            waitTrue(a,"[...document.querySelector('#native-component-list').options].some(o=>o.value==='ResistorElm')");
            evaluate(a,"(()=>{const l=document.querySelector('#native-component-list');l.value='ResistorElm';l.dispatchEvent(new Event('change'));document.querySelector('#native-component-preview').click();return true;})()");
            waitTrue(a,"(()=>{const i=document.querySelector('#native-preview-image');return !i.hidden&&i.complete&&i.naturalWidth>0&&document.querySelector('#native-preview-fields').textContent.includes('1000')})()");
            waitTrue(a,"document.querySelector('#frame').contentWindow.CircuitJS1.exportCircuit()===window.__catalogBefore");
            // A unique synthetic model avoids a persistent-name collision on reruns.
            evaluate(a,"(()=>{const n='AndroidCatalogAuditNPN'+Date.now();window.__catalogModel=n;document.querySelector('#native-model-text').value='<cir lib=\"1\"><tm nm=\"'+n+'\" f=\"0\" is=\"1e-14\" bf=\"123\"/></cir>';document.querySelector('#native-model-import').click();return true;})()");
            waitTrue(a,"(()=>{const s=document.querySelector('#frame').contentWindow.CircuitJS1;return s.csModels().some(g=>g.tag==='tm'&&g.models.some(m=>m.name===window.__catalogModel&&m.user))&&s.csExportUserModels().includes(window.__catalogModel)})()");
            waitTrue(a,"document.querySelector('#frame').contentWindow.CircuitJS1.exportCircuit()===window.__catalogBefore");
        } finally { a.runOnUiThread(a::finish); }
    }

    @Test public void instrumentsAndProjectPersistence() throws Exception {
        MainActivity a=launch();
        try {
            ready(a);
            forgetTestProject(a);
            loadExample(a,"ac-rms",true);
            waitTrue(a,"document.querySelector(\'#frame\').contentWindow.CircuitJS1.getTime()>=.002");
            evaluate(a,"document.querySelector(\'#frame\').contentWindow.CircuitJS1.setSimRunning(false);true");
            waitTrue(a,"(()=>{const e=document.querySelector('#probe');return !!e && [...e.options].some(o=>o.textContent.includes('Widerstand')) && !document.querySelector('#capture-start').disabled})()");
            evaluate(a,"(()=>{const p=document.querySelector('#probe');p.value=[...p.options].find(o=>o.textContent.includes('Widerstand')).value;document.querySelector('#capture-ms').value='40';document.querySelector('#capture-start').click();return true;})()");
            waitTrue(a,"document.querySelector('#capture-status').textContent!=='Bereit'");
            waitTrue(a,"document.querySelector('#capture-status').textContent!=='Messung läuft …'");
            assertEquals("Capture terminal status", "\"Messung abgeschlossen\"",evaluate(a,"document.querySelector('#capture-status').textContent"));
            waitTrue(a,"Math.abs(Number(document.querySelector('#m-rmsV').textContent)-10/Math.sqrt(2))<.08");
            waitTrue(a,"Math.abs(Number(document.querySelector('#m-rmsI').textContent)-.01/Math.sqrt(2))<.00008");
            waitTrue(a,"typeof window.CircuitSimNative?.postMessage==='function'");
            evaluate(a,"(()=>{document.querySelector('#project-name').value='Android-AC-reference';document.querySelector('#project-save').click();return true;})()");
            waitTrue(a,"document.querySelector('#project-status').textContent==='Gespeichert'");
        } finally { a.runOnUiThread(a::finish); }
        InstrumentationRegistry.getInstrumentation().waitForIdleSync();
        MainActivity restored=launch();
        try {
            ready(restored);
            waitTrue(restored,"[...document.querySelector('#project-list').options].some(o=>o.value==='Android-AC-reference')");
            evaluate(restored,"(()=>{const p=document.querySelector('#project-list');p.value='Android-AC-reference';p.dispatchEvent(new Event('change'));return true;})()");
            waitTrue(restored,"!document.querySelector('#project-load').disabled");
            // Native confirmation dialog is deliberately exercised, not bypassed.
            evaluate(restored,"setTimeout(()=>document.querySelector('#project-load').click(),0);true");
            UiDevice device=UiDevice.getInstance(InstrumentationRegistry.getInstrumentation());
            var confirm=device.wait(androidx.test.uiautomator.Until.findObject(androidx.test.uiautomator.By.res("android","button1")),10000);
            assertNotNull("project replacement confirmation",confirm);
            confirm.click();
            waitTrue(restored,"document.querySelector('#project-status').textContent==='Geladen'");
            waitTrue(restored,"document.querySelector('#frame').contentWindow.CircuitJS1.getElements().filter(e=>e.getType()==='ResistorElm').length===1");
            forgetTestProject(restored);
        } finally { restored.runOnUiThread(restored::finish); }
    }
    @Test public void nativeDocumentRoundTrip() throws Exception {
        var instr=InstrumentationRegistry.getInstrumentation();
        var resolver=instr.getTargetContext().getContentResolver();
        // Deterministic real ContentResolver fixture, with the picker response stubbed.
        // Optional MediaStore mode retains the external-provider integration probe.
        boolean mediaStore="media-store".equals(InstrumentationRegistry.getArguments().getString("documentFixture"));
        java.io.File localFixture=null;
        Uri uri;
        if(mediaStore){
            org.junit.Assume.assumeTrue(android.os.Build.VERSION.SDK_INT>=29);
            ContentValues meta=new ContentValues();
            meta.put(MediaStore.Downloads.DISPLAY_NAME,"circuitsim-test-"+System.nanoTime()+".txt");
            meta.put(MediaStore.Downloads.MIME_TYPE,"text/plain");
            meta.put(MediaStore.Downloads.IS_PENDING,1);
            uri=resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,meta);
        }else{
            java.io.File dir=new java.io.File(instr.getTargetContext().getCacheDir(),"instrumentation-documents");
            assertTrue("Fixture directory",dir.isDirectory()||dir.mkdirs());
            localFixture=java.io.File.createTempFile("circuitsim-test-",".txt",dir);
            uri=androidx.core.content.FileProvider.getUriForFile(instr.getTargetContext(),instr.getTargetContext().getPackageName()+".test-documents",localFixture);
        }
        assertNotNull(uri);
        android.util.Log.i("CircuitSimTest","Document fixture: "+(mediaStore?"MediaStore":"debug FileProvider"));
        // Confirm this provider URI is writable before attributing a failure to the app.
        try(OutputStream preflight=resolver.openOutputStream(uri,"wt")){
            assertNotNull("ContentProvider fixture is writable",preflight);preflight.write(new byte[]{65});
        }
        MainActivity a=null;
        Intents.init();
        try {
            a=launch();ready(a);
            final MainActivity screen=a;
            forgetTestOriginal(screen);
            Intent result=new Intent().setData(uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            intending(hasAction(Intent.ACTION_CREATE_DOCUMENT)).respondWith(new Instrumentation.ActivityResult(Activity.RESULT_OK,result));
            loadExample(screen,"dc-divider",true);
            waitTrue(screen,"(()=>{const a=document.querySelector('#frame').contentWindow.CircuitJS1.getElements().filter(e=>e.getType()==='ResistorElm');return a.length===2&&a.every(e=>Math.abs(Math.abs(e.getVoltageDiff())-5)<.005)})()");
            evaluate(screen,"document.querySelector('#frame').contentWindow.CircuitJS1.setSimRunning(false);true");
            waitTrue(screen,"!document.querySelector('#save').disabled && typeof window.CircuitSimNative?.postMessage==='function'");
            evaluate(screen,"document.querySelector('#save').click();true");
            waitTrue(screen,"['Datei gespeichert','Dateivorgang fehlgeschlagen'].includes(document.querySelector('#native-file-status').textContent)");
            assertEquals("Native export: "+evaluate(screen,"document.querySelector('#error').textContent"),"\"Datei gespeichert\"",evaluate(screen,"document.querySelector('#native-file-status').textContent"));
            intended(hasAction(Intent.ACTION_CREATE_DOCUMENT));
            String exported;
            try(InputStream in=resolver.openInputStream(uri);ByteArrayOutputStream out=new ByteArrayOutputStream()){
                assertNotNull(in);byte[] buf=new byte[8192];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);
                exported=out.toString("UTF-8");
            }
            assertTrue("nonempty circuit export",exported.length()>30);
            android.util.Log.i("CircuitSimTest","DC fixture export: "+exported.replace('\n','|'));
            loadExample(screen,"ac-rms",false);
            waitTrue(screen,"document.querySelector('#frame').contentWindow.CircuitJS1.getElements().filter(e=>e.getType()==='ResistorElm').length===1");
            intending(hasAction(Intent.ACTION_OPEN_DOCUMENT)).respondWith(new Instrumentation.ActivityResult(Activity.RESULT_OK,result));
            waitTrue(screen,"!document.querySelector('#load').disabled");
            evaluate(screen,"document.querySelector('#load').click();true");
            waitTrue(screen,"document.querySelector('#native-file-status').textContent==='Schaltung importiert'");
            intended(hasAction(Intent.ACTION_OPEN_DOCUMENT));
            evaluate(screen,"document.querySelector('#run').click();true");
            waitTrue(screen,"(()=>{const a=document.querySelector('#frame').contentWindow.CircuitJS1.getElements().filter(e=>e.getType()==='ResistorElm');return a.length===2&&a.every(e=>Math.abs(Math.abs(e.getVoltageDiff())-5)<.005)})()");
            // A malformed UTF-8 payload must be rejected before reaching the engine.
            try(OutputStream out=resolver.openOutputStream(uri,"wt")){assertNotNull(out);out.write(INVALID_UTF8);}
            evaluate(screen,"document.querySelector('#load').click();true");
            waitTrue(screen,"document.querySelector('#native-file-status').textContent==='Dateivorgang fehlgeschlagen'");
            waitTrue(screen,"document.querySelector('#frame').contentWindow.CircuitJS1.getElements().filter(e=>e.getType()==='ResistorElm').length===2");
            // Archive the same binary data without decoding or modifying the active circuit.
            waitTrue(screen,"document.querySelector('#original-status').textContent==='Originalarchiv bereit'");
            evaluate(screen,"document.querySelector('#original-import').click();true");
            waitTrue(screen,"document.querySelector('#native-file-status').textContent==='Originaldatei archiviert'");
            waitTrue(screen,"document.querySelector('#original-count').textContent.startsWith('1 von 1')");
            evaluate(screen,"document.querySelector('.original-export').click();true");
            waitTrue(screen,"['Datei gespeichert','Dateivorgang fehlgeschlagen'].includes(document.querySelector('#native-file-status').textContent)");
            assertEquals("Binary export status","\"Datei gespeichert\"",evaluate(screen,"document.querySelector('#native-file-status').textContent"));
            try(InputStream in=resolver.openInputStream(uri);ByteArrayOutputStream out=new ByteArrayOutputStream()){
                assertNotNull(in);byte[] buf=new byte[8192];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);
                assertArrayEquals(INVALID_UTF8,out.toByteArray());
            }
            forgetTestOriginal(screen);
        } finally {
            if(a!=null){final MainActivity screen=a;screen.runOnUiThread(screen::finish);}
            Intents.release();
            if(localFixture!=null){if(!localFixture.delete())android.util.Log.w("CircuitSimTest","Local fixture cleanup failed");}
            else resolver.delete(uri,null,null);
        }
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
            loadExample(a,"dc-divider",true);
            waitTrue(a,"(()=>{const s=document.querySelector('#frame').contentWindow.CircuitJS1;const a=s.getElements().filter(e=>e.getType()==='ResistorElm');return a.length===2&&a.every(e=>Math.abs(Math.abs(e.getVoltageDiff())-5)<.005)})()");
            // The complete catalog must also be available on the installed offline app.
            waitTrue(a,"document.querySelector('#catalog-status').textContent==='Offline-Katalog bereit'");
            assertEquals("Catalog count", "\"376 von 376 Schaltungen\"",evaluate(a,"document.querySelector('#catalog-count').textContent"));
            evaluate(a,"(()=>{const s=document.querySelector('#catalog-source');s.value='voltsim';s.dispatchEvent(new Event('change'));return true;})()");
            waitTrue(a,"document.querySelector('#catalog-list').options.length===5");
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
