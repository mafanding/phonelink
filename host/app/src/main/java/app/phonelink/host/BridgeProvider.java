package app.phonelink.host;

import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.*;

/** Same-UID Binder handoff; shell-only fixed lifecycle diagnostics. No business API is exposed. */
public final class BridgeProvider extends ContentProvider {
    static volatile IBinder bridge;
    @Override public boolean onCreate(){return true;}
    @Override public Bundle call(String method,String arg,Bundle extras){
        if(Binder.getCallingUid()==2000){
            if("status".equals(method)){
                Bundle status=new Bundle();
                status.putBoolean("activated",bridge!=null&&bridge.isBinderAlive());
                status.putString("privilege",HostService.bridgeState);
                status.putString("connection",HostService.connection);
                status.putString("media",HostService.media);
                long identity=Binder.clearCallingIdentity();
                try{status.putString("exitReasons",ExitReasonHelper.formatRecentExits(getContext(),3,false));}
                finally{Binder.restoreCallingIdentity(identity);}
                return status;
            }
            if("deactivate".equals(method)){
                IBinder current=bridge;long identity=Binder.clearCallingIdentity();
                try{if(current!=null)IHostBridge.Stub.asInterface(current).destroy();}catch(RemoteException ignored){}
                finally{Binder.restoreCallingIdentity(identity);}
                return Bundle.EMPTY;
            }
        }
        if(Binder.getCallingUid()!=android.os.Process.myUid())throw new SecurityException("Only this APK UID may attach");
        if(!"attach".equals(method)||extras==null)throw new IllegalArgumentException("Invalid handoff");
        Bundle result=new Bundle();result.putInt("version",BuildConfig.VERSION_CODE);
        if(extras.getInt("version")!=BuildConfig.VERSION_CODE)return result;
        IBinder candidate=extras.getBinder("bridge");
        if(candidate==null||!candidate.isBinderAlive())throw new IllegalArgumentException("Dead bridge");
        boolean wake=bridge!=candidate||!HostService.running;
        bridge=candidate;result.putBoolean("accepted",true);
        long identity=Binder.clearCallingIdentity();
        try{if(wake)getContext().startForegroundService(new Intent(getContext(),HostService.class));}
        finally{Binder.restoreCallingIdentity(identity);}
        return result;
    }
    @Override public Cursor query(Uri u,String[] p,String s,String[] a,String o){throw new UnsupportedOperationException();}
    @Override public String getType(Uri u){return null;}
    @Override public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
    @Override public int delete(Uri u,String s,String[] a){throw new UnsupportedOperationException();}
    @Override public int update(Uri u,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
}
