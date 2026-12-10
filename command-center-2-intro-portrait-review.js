'use strict';
(function(){
  let overlay=null,frame=null,timer=0,started=false,previousFocus=null;
  function close(){
    clearTimeout(timer);
    const old=overlay;
    overlay=null;frame=null;started=false;
    if(old)old.remove();
    if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});
    previousFocus=null;
  }
  function play(){
    close();
    previousFocus=document.activeElement;
    overlay=document.createElement('div');
    overlay.id='mcsb-awakening-portrait-overlay';
    overlay.setAttribute('role','dialog');overlay.setAttribute('aria-label','The Awakening startup intro');
    overlay.setAttribute('aria-modal','true');
    overlay.style.cssText='position:fixed;inset:0;z-index:2147483646;background:#030508;display:grid;place-items:center;overflow:hidden;';
    frame=document.createElement('iframe');
    frame.title='The Awakening – approved portrait intro';
    frame.src='./command-center-2-awakening-portrait.html?embed=1';
    frame.allow='autoplay';
    frame.style.cssText='display:block;width:100%;height:100%;border:0;background:#030508;';
    frame.addEventListener('error',close,{once:true});
    overlay.append(frame);
    document.body.append(overlay);
    frame.focus();
    timer=setTimeout(close,8500);
  }
  window.addEventListener('message',e=>{
    if(e.origin!==location.origin||!frame||e.source!==frame.contentWindow)return;
    if(e.data?.type==='mcsb-awakening-ready'&&!started){
      started=true;clearTimeout(timer);timer=setTimeout(close,11000);
    }else if(e.data?.type==='mcsb-awakening-complete'||e.data?.type==='mcsb-awakening-error')close();
  });
  document.addEventListener('keydown',e=>{if(overlay&&e.key==='Escape'){e.preventDefault();close()}});
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&overlay)close()});
  window.MCSBIntro={play,close};
})();