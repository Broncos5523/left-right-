'use strict';
(function(){
  let timer,video,configPromise;
  const config=()=>configPromise??=(fetch('./assets/gamecenter/awakening.json',{cache:'no-cache'}).then(r=>r.ok?r.json():null).catch(()=>null));
  function close(){clearTimeout(timer);document.querySelectorAll('.cc-intro-audio').forEach(x=>x.remove());if(video){video.pause();video.remove();video=null}document.getElementById('intro')?.classList.add('hidden')}
  async function play(){
    close();const el=document.getElementById('intro');if(!el)return;
    const reveal=el.querySelector('.reveal');
    reveal.innerHTML='<img src="./assets/gamecenter/command-center-approved.jpg" alt="Man Cave Sports Book Command Center" style="width:min(92vw,650px);height:auto"><small>THE AWAKENING</small>';
    el.classList.remove('hidden');
    timer=setTimeout(close,1800);
    const c=await config();if(el.classList.contains('hidden')||!c||c.status!=='verified'||!c.video)return;
    const url=new URL(c.video,location.href);if(url.origin!==location.origin||!url.pathname.endsWith('.mp4'))return;
    clearTimeout(timer);video=document.createElement('video');video.src=url.href;video.muted=true;video.playsInline=true;video.preload='metadata';video.setAttribute('aria-label','The Awakening cinematic introduction');video.className='cc-intro-video';
    const audio=document.createElement('button');audio.textContent='Enable startup audio';audio.className='cc-intro-audio';audio.onclick=()=>{if(video){video.muted=false;audio.remove()}};el.append(audio);
    const cleanup=()=>{audio.remove();close()};video.onended=cleanup;video.onerror=cleanup;el.prepend(video);
    timer=setTimeout(cleanup,30000);try{await video.play()}catch{cleanup()}
  }
  window.MCSBIntro={play,close};
})();
