package com.roga.dinnerspinner;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import android.net.Uri;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.View;
import android.webkit.*;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;

public class MainActivity extends Activity {
    private static final String ORIGIN="https://appassets.androidplatform.net";
    private static final int IMPORT=10, EXPORT=11, PICK_LOGO=12;
    private WebView web;
    private String pendingExport, pendingLogoToken;
    private long lastTick=0;
    @Override public void onCreate(Bundle saved){
        super.onCreate(saved);
        web=new WebView(this);
        setContentView(web);
        web.setBackgroundColor(Color.rgb(20,23,27));
        WebSettings s=web.getSettings();
        s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);s.setAllowContentAccess(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setMediaPlaybackRequiresUserGesture(true);
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest req){
                Uri url=req.getUrl();
                return !(ORIGIN.equals(url.getScheme()+"://"+url.getHost()) && url.getPath()!=null && url.getPath().startsWith("/assets/"));
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest req){
                Uri u=req.getUrl();
                if(!"https".equals(u.getScheme())||!"appassets.androidplatform.net".equals(u.getHost()))return null;
                String p=u.getPath();
                if(p==null||!p.startsWith("/assets/")||p.contains(".."))return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",null,new ByteArrayInputStream(new byte[0]));
                String name=p.substring("/assets/".length());if(name.isEmpty())name="index.html";
                String mime=name.endsWith(".html")?"text/html":name.endsWith(".css")?"text/css":name.endsWith(".js")?"application/javascript":name.endsWith(".png")?"image/png":name.endsWith(".webmanifest")?"application/manifest+json":"application/octet-stream";
                try{return new WebResourceResponse(mime,mime.equals("image/png")?null:"UTF-8",getAssets().open(name));}
                catch(IOException ex){return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",null,new ByteArrayInputStream(new byte[0]));}
            }
        });
        web.loadUrl(ORIGIN+"/assets/index.html");
    }
    private void js(String function,String value){web.evaluateJavascript("window."+function+"("+JSONObject.quote(value)+")",null);}
    private void vibrate(long duration){Vibrator v=(Vibrator)getSystemService(VIBRATOR_SERVICE);if(v!=null&&v.hasVibrator())v.vibrate(VibrationEffect.createOneShot(duration,VibrationEffect.DEFAULT_AMPLITUDE));}
    private class Bridge {
        @JavascriptInterface public void tick(){runOnUiThread(()->{long now=android.os.SystemClock.elapsedRealtime();if(now-lastTick>85){lastTick=now;vibrate(8);}});}
        @JavascriptInterface public void winner(){runOnUiThread(()->vibrate(35));}
        @JavascriptInterface public void setTheme(String theme){runOnUiThread(()->{boolean light="light".equals(theme);int c=Color.parseColor(light?"#F8F5ED":"#14171B");getWindow().setStatusBarColor(c);getWindow().setNavigationBarColor(c);getWindow().getDecorView().setSystemUiVisibility(light?View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR:0);});}
        @JavascriptInterface public void exportBackup(String name,String value){runOnUiThread(()->{if(value==null||value.length()>8000000){js("nativeToast","Backup too large");return;}pendingExport=value;Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/json").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,name);try{startActivityForResult(intent,EXPORT);}catch(Exception ex){pendingExport=null;js("nativeToast","Could not open file picker");}});}
        @JavascriptInterface public void pickLogoImage(String token){runOnUiThread(()->{
            if(token==null||!token.matches("[0-9]{1,12}"))return;
            pendingLogoToken=token;
            Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
            try{startActivityForResult(i,PICK_LOGO);}catch(Exception ex){pendingLogoToken=null;deliverLogo(token,"");}
        });}
        @JavascriptInterface public void importBackup(){runOnUiThread(()->{Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE);try{startActivityForResult(i,IMPORT);}catch(Exception ex){js("nativeToast","Could not open file picker");}});}
    }
    @Override protected void onActivityResult(int request,int result,Intent data){
        super.onActivityResult(request,result,data);
        if(request==PICK_LOGO){
            String token=pendingLogoToken;pendingLogoToken=null;
            if(token!=null&&result==RESULT_OK&&data!=null&&data.getData()!=null){
                Uri uri=data.getData();
                new Thread(()->{String resultImage="";try{resultImage=readLogo(uri);}catch(Exception|OutOfMemoryError ex){/* report unsupported/oversized image */}
                    String finalImage=resultImage;runOnUiThread(()->deliverLogo(token,finalImage));
                }).start();
            }
            return;
        }
        if(result!=RESULT_OK||data==null||data.getData()==null){if(request==EXPORT)pendingExport=null;return;}
        Uri uri=data.getData();
        try{
            if(request==EXPORT&&pendingExport!=null){try(OutputStream out=getContentResolver().openOutputStream(uri,"wt")){if(out==null)throw new IOException();out.write(pendingExport.getBytes(StandardCharsets.UTF_8));}pendingExport=null;js("nativeToast","Backup exported");}
            else if(request==IMPORT){try(InputStream in=getContentResolver().openInputStream(uri);ByteArrayOutputStream out=new ByteArrayOutputStream()){if(in==null)throw new IOException();byte[] buffer=new byte[8192];int read;while((read=in.read(buffer))!=-1){if(out.size()+read>8000000)throw new IOException("Too large");out.write(buffer,0,read);}js("receiveBackup",out.toString(StandardCharsets.UTF_8.name()));}}
        }catch(Exception ex){pendingExport=null;js("nativeToast","Unable to read or write that backup");}
    }
    private void deliverLogo(String token,String value){
        if(!isFinishing()&&!isDestroyed()&&web!=null)web.evaluateJavascript("window.receiveLogoUpload("+JSONObject.quote(token)+","+JSONObject.quote(value)+")",null);
    }
    private String readLogo(Uri uri) throws IOException {
        byte[] bytes;
        try(InputStream in=getContentResolver().openInputStream(uri);ByteArrayOutputStream out=new ByteArrayOutputStream()){
            if(in==null)throw new IOException("Missing image");
            byte[] buf=new byte[8192];int n;
            while((n=in.read(buf))!=-1){if(out.size()+n>20*1024*1024)throw new IOException("Image too large");out.write(buf,0,n);}
            bytes=out.toByteArray();
        }
        BitmapFactory.Options options=new BitmapFactory.Options();
        options.inJustDecodeBounds=true;BitmapFactory.decodeByteArray(bytes,0,bytes.length,options);
        if(options.outWidth<1||options.outHeight<1)throw new IOException("Invalid image");
        int largest=Math.max(options.outWidth,options.outHeight);
        options.inSampleSize=1;while(largest/options.inSampleSize>2048)options.inSampleSize*=2;
        options.inJustDecodeBounds=false;
        Bitmap bmp=BitmapFactory.decodeByteArray(bytes,0,bytes.length,options);
        if(bmp==null)throw new IOException("Invalid image");
        try{
            for(int max=1024;max>=128;max=(int)(max*.75)){
                float scale=Math.min(1f,(float)max/Math.max(bmp.getWidth(),bmp.getHeight()));
                Bitmap sized=Bitmap.createScaledBitmap(bmp,Math.max(1,Math.round(bmp.getWidth()*scale)),Math.max(1,Math.round(bmp.getHeight()*scale)),true);
                try{
                    for(int quality:new int[]{94,85,72}){
                        ByteArrayOutputStream out=new ByteArrayOutputStream();
                        if(sized.compress(Bitmap.CompressFormat.WEBP,quality,out)&&out.size()<=269970){
                            String data="data:image/webp;base64,"+Base64.encodeToString(out.toByteArray(),Base64.NO_WRAP);
                            if(data.length()<=360000)return data;
                        }
                    }
                }finally{if(sized!=bmp)sized.recycle();}
            }
        }finally{bmp.recycle();}
        return "";
    }
    @Override public void onBackPressed(){web.evaluateJavascript("(function(){let a=[...document.querySelectorAll('dialog[open]')];if(a.length){a[a.length-1].close();return true}return false})()",result->{if(!"true".equals(result))super.onBackPressed();});}
    @Override protected void onDestroy(){if(web!=null){web.removeJavascriptInterface("AndroidBridge");web.destroy();}super.onDestroy();}
}
