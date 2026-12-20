/* ===== يلا نذاكر — حفظ التقدم على السحابة (تسجيل دخول بجوجل + Firestore) ===== */
(function(){
  "use strict";
  var FBCFG = {
    apiKey: "AIzaSyBU-yVhdMtaXyos7CqLsp30CWb3JODPIZI",
    authDomain: "yalla-nezaker.firebaseapp.com",
    projectId: "yalla-nezaker",
    storageBucket: "yalla-nezaker.firebasestorage.app",
    messagingSenderId: "649053921597",
    appId: "1:649053921597:web:df5810c8f3fc1252f5e554"
  };
  var K_G = "yn_google";
  var app = null, auth = null, db = null;
  var ready = false, uid = null, gEmail = "", gName = "";
  var status = "off";            /* off | syncing | on | offline | err */
  var lastSyncAt = 0, pushTimer = null, busy = false, lastSnap = "";
  var isAdmin = false;
  var approval = "unknown", gateUnsub = null;   /* unknown | pending | rejected | approved */

  function T(a, e){ return (typeof LANG !== "undefined" && LANG === "en") ? (e || a) : a; }
  function gc(k, d){ try{ var v = LS.get(k); return v ? JSON.parse(v) : d; }catch(e){ return d; } }
  function sc(k, v){ try{ LS.set(k, JSON.stringify(v)); }catch(e){} }
  function now(){ return Date.now(); }
  function validKey(k){ return typeof k === "string" && /^\d+-\d+-\d+$/.test(k); }

  var GICON = '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.4 5.4 2.5 13.2l7.8 6.1C12.2 13.2 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-2.8-.4-4.1H24v8.1h12.5c-.3 2.1-1.6 5.2-4.6 7.3l7.1 5.5c4.2-3.9 7.1-9.6 7.1-16.8z"/><path fill="#FBBC05" d="M10.3 28.7A14.6 14.6 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.8-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.5 10.8l7.8-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.1-5.5c-1.9 1.3-4.5 2.3-8.8 2.3-6.4 0-11.8-3.7-13.7-8.8l-7.8 6.1C6.4 42.6 14.6 48 24 48z"/></svg>';

  /* ---------- البيانات ---------- */
  function localUser(){
    var u = {};
    try{ u = usersAll()[SESSION] || {}; }catch(e){}
    return u;
  }
  function currentSnap(){
    var d = {
      v: 1,
      done: Object.keys(DONE).filter(function(k){ return DONE[k]; }).sort(),
      scores: (typeof scoresAll === "function") ? scoresAll() : [],
      plan: (typeof planCfg === "function") ? planCfg() : null,
      rem: (typeof remCfg === "function") ? remCfg() : null,
      today: (typeof todayRec === "function") ? todayRec() : null,
      timer: (typeof timerState === "function") ? timerState() : null,
      last: LS.get("yn_last") || "",
      lang: (typeof LANG !== "undefined" ? LANG : "ar"),
      theme: LS.get("yn_theme") || "auto",
      name: localUser().name || "",
      photo: localUser().photo || "",
      provider: localUser().provider || "",
      createdAt: localUser().createdAt || 0,
      vip: localUser().vip || "",
      status: localUser().status || "",
      lastApply: localUser().lastApply || 0,
      badge: localUser().badge || "",
      badgeAt: localUser().badgeAt || 0,
      doneCount: Object.keys(DONE).filter(function(k){ return DONE[k]; }).length
    };
    return d;
  }
  function snapKey(d){ var c = JSON.parse(JSON.stringify(d)); delete c.name; delete c.photo; delete c.provider; delete c.doneCount; return JSON.stringify(c); }

  function mergeData(a, b){
    a = a || {}; b = b || {};
    var out = { v: 1 };
    var seen = {};
    (a.done || []).concat(b.done || []).forEach(function(k){ if(validKey(k)) seen[k] = 1; });
    out.done = Object.keys(seen).sort();

    var sm = {};
    (a.scores || []).concat(b.scores || []).forEach(function(s){
      if(s && typeof s === "object") sm[JSON.stringify([s.t||0, s.k||"quiz", s.s||0, s.c||0, s.n||0])] = s;
    });
    out.scores = Object.keys(sm).map(function(k){ return sm[k]; });

    var an = a.updatedAt || 0, bn = b.updatedAt || 0;
    var newer = bn > an ? b : a, older = bn > an ? a : b;
    ["plan", "rem", "today", "timer"].forEach(function(f){
      out[f] = (newer[f] !== undefined && newer[f] !== null) ? newer[f]
             : (older[f] !== undefined && older[f] !== null) ? older[f] : null;
    });
    var la = a.last || "", lb = b.last || "";
    out.last = la > lb ? la : lb;
    out.lang = newer.lang || older.lang || "ar";
    out.theme = newer.theme || older.theme || "auto";
    /* الملف الشخصي: اللي جاي من الحساب الحالي (a) هو اللي يكسب */
    out.name = a.name || b.name || "";
    out.photo = a.photo || b.photo || "";
    out.provider = a.provider || b.provider || "";
    out.email = a.email || b.email || "";
    var cs = [a.createdAt || 0, b.createdAt || 0].filter(function(x){ return x > 0; });
    out.createdAt = cs.length ? Math.min.apply(null, cs) : Date.now();
    out.banned = (b.banned === true) || (a.banned === true);
    out.vip = (b.vip !== undefined && b.vip !== null && b.vip !== "") ? b.vip : (a.vip || "");
    /* حالة الموافقة: السيرفر هو اللي يحددها */
    out.status = b.status || a.status || "";
    out.lastApply = Math.max(a.lastApply || 0, b.lastApply || 0);
    /* الشارة: الطالب بيختارها والأدمن يقدر يغيّرها — الأحدث زمنًا هو اللي يكسب */
    var ba = a.badgeAt || 0, bb = b.badgeAt || 0;
    if(bb >= ba){ out.badge = b.badge || ""; out.badgeAt = bb || ba; }
    else { out.badge = a.badge || ""; out.badgeAt = ba; }
    out.doneCount = out.done.length;
    out.updatedAt = Math.max(an, bn);
    return out;
  }

  function applyData(d){
    if(!d) return;
    if(SESSION && SESSION !== "guest"){
      var u = usersAll();
      var rec = u[SESSION] || { name: d.name || SESSION, hash: "", done: [] };
      rec.done = (d.done || []).filter(validKey);
      if(d.name) rec.name = d.name;
      if(d.photo) rec.photo = d.photo;
      if(d.provider) rec.provider = d.provider;
      if(d.createdAt) rec.createdAt = d.createdAt;
      rec.vip = d.vip || "";
      if(d.vipSince) rec.vipSince = d.vipSince;
      else if((d.vip === "black" || d.vip === true) && !rec.vipSince){ rec.vipSince = Date.now(); try{ pushNow("quiet"); }catch(e){} }
      if(d.badge !== undefined){ rec.badge = d.badge || ""; }
      if(d.badgeAt) rec.badgeAt = d.badgeAt;
      if(d.status !== undefined) rec.status = d.status || "";
      if(d.lastApply) rec.lastApply = d.lastApply;
      u[SESSION] = rec;
      saveUsers(u);
      loadProg(SESSION);
      try{ setName(rec.name || SESSION); }catch(e){}
    }
    if(Array.isArray(d.scores)) cfgSet("yn_scores", d.scores);
    if(d.plan) cfgSet("yn_plan", d.plan);
    if(d.rem) cfgSet("yn_rem", d.rem);
    if(d.today && Array.isArray(d.today.keys)) cfgSet("yn_today", d.today);
    if(d.timer) cfgSet("yn_timer", d.timer);
    if(d.last) LS.set("yn_last", d.last);
    if(d.lang && typeof LANG !== "undefined"){
      LANG = d.lang;
      try{ LS.set("yn_lang", LANG); if(typeof applyLang === "function") applyLang(); }catch(e){}
    }
    if(d.theme) LS.set("yn_theme", d.theme);
  }

  /* ---------- الحالة على الشاشة ---------- */
  function statusText(){
    if(status === "syncing") return T("بيتحفظ…", "Saving…");
    if(status === "on") return T("متزامن", "Synced");
    if(status === "offline") return T("مش متصل — هيتحفظ لما النت يرجع", "Offline — will save when you are back online");
    if(status === "err") return T("المزامنة وقعت — جرّب تفتح البرنامج تاني", "Sync failed — reopen the app to retry");
    return T("مش مسجل بجوجل", "Not signed in with Google");
  }
  function paintStatus(){
    ensureBadgeCard();
    var el = document.getElementById("yncloudst");
    if(!el) return;
    var cls = status === "on" ? "on" : status === "syncing" ? "sync" : status === "err" ? "err" : "";
    el.innerHTML = '<span class="dot ' + cls + '"></span><span>' + statusText() + '</span>' +
      (lastSyncAt && status === "on" ? '<span class="n"> · ' + fmtTime(lastSyncAt) + '</span>' : "");
  }
  function setStatus(s){ status = s; paintStatus(); }

  /* ---------- السحابة ---------- */
  function docRef(){ return db.collection("users").doc(uid); }

  function pushNow(immediate){
    if(!ready || !uid || !auth.currentUser || busy) return;
    if(approval !== "approved") return;
    if(!navigator.onLine){ setStatus("offline"); return; }
    busy = true;
    var mine = currentSnap();
    var ref = docRef();
    db.runTransaction(function(tx){
      return tx.get(ref).then(function(snap){
        var remote = snap.exists ? snap.data() : null;
        var merged = mergeData(mine, remote || {});
        merged.email = gEmail || "";
        merged.updatedAt = now();
        merged._srv = firebase.firestore.FieldValue.serverTimestamp();
        tx.set(ref, merged, { merge: false });
        return merged;
      });
    }).then(function(merged){
      busy = false;
      lastSyncAt = now();
      sc("yn_cloud_at", { at: lastSyncAt, uid: uid });
      applyData(merged);
      if(merged.banned === true){ lockAccount(); return; }
      lastSnap = snapKey(currentSnap());
      setStatus("on");
      if(immediate !== "quiet"){ try{ if(SESSION) home(); }catch(e){} }
    }).catch(function(err){
      busy = false;
      var code = (err && err.code) || "";
      if(code.indexOf("permission-denied") >= 0 && uid){
        /* يمكن الحساب محظور: القراءة مسموحة عشان نعرف السبب */
        db.collection("users").doc(uid).get().then(function(snap){
          if(snap.exists && snap.data().banned === true) lockAccount();
          else setStatus("err");
        }).catch(function(){ setStatus("err"); });
        return;
      }
      setStatus(navigator.onLine ? "err" : "offline");
    });
  }
  function scheduleSync(){
    if(!ready || !uid) return;
    if(pushTimer) clearTimeout(pushTimer);
    setStatus("syncing");
    pushTimer = setTimeout(function(){ pushTimer = null; pushNow("quiet"); }, 2500);
  }

  function enterCloud(user){
    var key = "g_" + user.uid;
    gEmail = user.email || "";
    gName = user.displayName || user.email || "";
    var prov = "";
    try{ prov = (user.providerData && user.providerData[0] && user.providerData[0].providerId) || ""; }catch(e){}
    var mine = currentSnap();
    mine.updatedAt = (gc("yn_cloud_at", {}).at) || 0;
    if(gName) mine.name = gName;
    if(user.photoURL) mine.photo = user.photoURL;
    if(prov) mine.provider = prov;
    if(gEmail) mine.email = gEmail;
    var users = usersAll();
    var rec = users[key] || { name: gName, hash: "", done: [] };
    rec.name = gName || rec.name || key;
    if(user.photoURL) rec.photo = user.photoURL;
    if(prov) rec.provider = prov;
    users[key] = rec;
    saveUsers(users);
    SESSION = key;
    LS.set("yn_session", key);
    sc(K_G, { uid: user.uid, email: gEmail, name: gName });
    var merged = mergeData(mine, {});
    applyData(merged);
    setStatus("syncing");
    checkAdmin();
    startGate(user);
  }

  function signIn(which){
    if(!ready){
      alert(T("البرنامج لسه بيحمّل تسجيل الدخول. استنى ثانية وجرب تاني.", "Sign-in is still loading. Try again in a moment."));
      return;
    }
    which = (which === "facebook") ? "facebook" : "google";
    var provider = (which === "facebook") ? new firebase.auth.FacebookAuthProvider() : new firebase.auth.GoogleAuthProvider();
    if(which === "facebook") provider.setCustomParameters({ display: "popup" });
    else provider.setCustomParameters({ prompt: "select_account" });
    lastAuthErr = "";
    /* بنجرّب النافذة المنبثقة الأول حتى لو التطبيق متثبت (standalone):
       التحويل الكامل على أندرويد بيتكسر مع تخزين الطرف التالت في كروم
       (الصفحة بترجع من جوجل من غير جلسة، فبتفضل واقفة على تسجيل الدخول). */
    auth.signInWithPopup(provider).then(function(){
      lastAuthErr = "";
    }).catch(function(err){
      var c = (err && err.code) || String(err);
      if(c === "auth/popup-closed-by-user" || c === "auth/cancelled-popup-request"){ return; }
      lastAuthErr = c;
      var standalone = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
      if(standalone){
        /* جوه التطبيق المتثبت: التحويل الكامل بيتكسر على أندرويد، فبنوجّه
           المستخدم يفتح البرنامج في كروم عادي ويكمّل الدخول هناك (نفس التخزين). */
        showStandaloneHelp();
        return;
      }
      try{ sessionStorage.setItem("yn_auth_redirect", "1"); }catch(e){}
      auth.signInWithRedirect(provider).catch(function(e2){
        lastAuthErr = ((e2 && e2.code) || c);
        setStatus("err");
        paintAuthErr();
      });
    });
  }
  var lastAuthErr = "";
  function showStandaloneHelp(){
    try{
      if(document.getElementById("ynstandalone")) return;
      var box = document.querySelector(".auth");
      if(!box) return;
      var p = document.createElement("div");
      p.id = "ynstandalone";
      p.style.cssText = "margin-top:14px;padding:12px;border-radius:12px;background:rgba(185,28,28,.08);border:1px solid rgba(185,28,28,.35);font-size:13.5px;line-height:1.6";
      p.innerHTML = '<b>' + T("الدخول من جوه التطبيق مش شغال على الجهاز ده.","Sign-in inside the installed app is not working on this device.") + '</b><br>' +
        T("افتح البرنامج في كروم عادي وسجّل الدخول هناك مرة واحدة — بعدها التطبيق هيلاقيك مسجّل.","Open the app in normal Chrome and sign in once there — after that the app will find you signed in.") + '<br>' +
        '<a class="gbtn" style="text-decoration:none;margin-top:10px" target="_blank" rel="noopener" href="' + location.origin + location.pathname + '">' +
        T("افتح في كروم","Open in Chrome") + '</a>';
      box.appendChild(p);
    }catch(e){}
  }
  function paintAuthErr(){
    try{
      var el = document.getElementById("ynautherr");
      if(!el){
        var box = document.querySelector(".auth");
        if(!box) return;
        el = document.createElement("p");
        el.id = "ynautherr";
        el.style.cssText = "font-size:12.5px;color:#b91c1c;margin-top:10px;font-weight:700;direction:ltr";
        box.appendChild(el);
      }
      el.textContent = lastAuthErr ? ("auth error: " + lastAuthErr) : "";
      if(!lastAuthErr && el.parentNode) el.parentNode.removeChild(el);
    }catch(e){}
  }
  function authRetry(){ try{ signIn("google"); }catch(e){} }

  function cloudSignOut(){
    approval = "unknown";
    if(gateUnsub){ try{ gateUnsub(); }catch(e){} gateUnsub = null; }
    var g = document.getElementById("yngate");
    if(g && g.parentNode) g.parentNode.removeChild(g);
    sc(K_G, null);
    try{ LS.del(K_G); }catch(e){}
    uid = null; gEmail = ""; gName = "";
    setStatus("off");
    if(auth){ try{ auth.signOut(); }catch(e){} }
  }

  var VIP_NAMES = { gold: ["ذهبي", "Gold"], silver: ["فضي", "Silver"], diamond: ["ماسي", "Diamond"] };
  function vipBadge(tier){
    tier = String(tier || "gold");
    var nm = VIP_NAMES[tier] || VIP_NAMES.gold;
    return '<span class="vipbadge ' + tier + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.7 5.9 6.4.7-4.8 4.3 1.3 6.3L12 16.6 6.4 19.8l1.3-6.3L2.9 9.2l6.4-.7z"/></svg><b>' + T(nm[0], nm[1]) + '</b></span>';
  }

  /* درجة VIP: ذهبي < ماسي < أسود. true القديمة معناها أعلى درجة. */
  var VIP_RANK = { gold: 1, diamond: 2, black: 3 };
  var VIP_TOP  = { 1: "vip_gold", 2: "vip_diamond", 3: "vip_black" };
  function vipRankOf(rec){
    rec = rec || myRec();
    var v = rec.vip;
    if(v === true) return 3;
    if(typeof v === "string" && VIP_RANK[v]) return VIP_RANK[v];
    return 0;
  }
  function vipAllows(badgeId){
    var r = window.YNB ? YNB.vipRank(badgeId) : 0;
    return r > 0 && r <= vipRankOf();
  }
  function chipBadgeId(rec){
    rec = rec || myRec();
    var b = rec.badge || "";
    if(!window.YNB) return "";
    var lvl = vipRankOf(rec);
    if(lvl){
      if(YNB.isVip(b) && YNB.vipRank(b) <= lvl) return b;
      return VIP_TOP[lvl];
    }
    if(b) return b;
    return isAdmin() ? "star_black" : "";
  }

  function myRec(){ try{ return usersAll()[SESSION] || {}; }catch(e){ return {}; } }
  function profilePhoto(){ return myRec().photo || ""; }

  function paintAvatar(){
    /* 1) الأفاتار القديم لو موجود */
    var av = document.querySelector(".v-av");
    if(av){
      var url = profilePhoto();
      if(url){
        av.style.backgroundImage = 'url("' + String(url).replace(/"/g, "%22") + '")';
        av.style.backgroundSize = "cover";
        av.style.backgroundPosition = "center";
        av.style.color = "transparent";
        av.textContent = "";
      } else {
        av.style.backgroundImage = "";
        av.style.color = "";
      }
    }
    /* 2) شارة الحساب في هيدر البرنامج */
    var brand = document.querySelector(".yn-head .yh-brand");
    if(!brand) return;
    var old = brand.querySelector(".yn-user");
    if(old) old.parentNode.removeChild(old);
    if(!SESSION || SESSION === "guest") return;
    var rec = myRec();
    var nm = rec.name || "";
    var ph = rec.photo || "";
    if(!nm && !ph) return;
    var el = document.createElement("div");
    el.className = "yn-user";
    el.setAttribute("dir", "auto");
    var html = ph
      ? '<img src="' + esc(ph) + '" alt="" referrerpolicy="no-referrer">'
      : '<span class="ph">' + esc((nm || "ط").charAt(0)) + '</span>';
    var bId = chipBadgeId(rec);
    var bd = (bId && window.YNB) ? YNB.el(bId, 16) : "";
    html += '<span class="un"><b>' + esc(nm) + '</b>';
    if(bd) html = html.replace('</b>', '</b>' + bd);

    html += '</span>';
    el.innerHTML = html;
    brand.appendChild(el);
  }

  var OWNER_EMAILS = ["yousefsayed1422011@gmail.com", "nabieh822006@gmail.com"];
  function checkAdmin(){
    if(!ready || !uid) return;
    var em = "";
    try{ em = (auth && auth.currentUser && auth.currentUser.email) || ""; }catch(e){}
    if(!em){ try{ em = myRec().email || ""; }catch(e){} }
    isAdmin = OWNER_EMAILS.indexOf(String(em).toLowerCase()) >= 0;
    try{ paintAvatar(); }catch(e){}
    if(document.getElementById("yncloud")) paintStatus();
  }

  /* ---------- واجهة تسجيل الدخول ---------- */
  var FICON = '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#1877F2" d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.96h-1.51c-1.49 0-1.96.93-1.96 1.89v2.26h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07z"/></svg>';
  function authBlock(){
    return '<button type="button" class="gbtn" onclick="YNCloud.signIn(\'google\')">' + GICON + '<span>' +
      T("الدخول بحساب جوجل", "Continue with Google") + '</span></button>' +
      '<p class="gnote">' + T("تقدّمك يتحفظ على حسابك، وتفتحه من أي جهاز.", "Your progress saves to your account and opens on any device.") + '</p>' +
      '<div class="gor"><span>' + T("أو بحساب على الجهاز", "or with an account on this device") + '</span></div>';
  }
  function loginScreen(){
    var logo = "";
    try{ logo = (typeof logoHTML === "function") ? logoHTML() : ""; }catch(e){}
    var note = ready
      ? T("سجّل بحساب جوجل عشان تقدّمك يتحفظ على السيرفر وتفتحه من أي جهاز.",
          "Sign in with Google so your progress is saved and opens on any device.")
      : T("النت مش متاح دلوقتي. تقدر تفتح البرنامج وتذاكر عادي، وتقدّمك هيتحفظ على الجهاز لحد ما تدخل بحساب.",
          "No connection right now. You can still open the app and study; progress stays on this device until you sign in.");
    var btn = ready
      ? '<button type="button" class="gbtn" onclick="YNCloud.signIn()">' + GICON + '<span>' + T("الدخول بحساب جوجل", "Continue with Google") + '</span></button>'
      : '';
    A.innerHTML = '<div class="auth"><div class="logo-mini">' + logo + '</div>' +
      '<h1>' + T("تسجيل الدخول", "Sign in") + '</h1>' +
      '<p class="n">' + note + '</p>' + btn +

      '<p class="n" style="margin-top:12px;font-size:13px">' + T("أول مرة تدخل، صاحب البرنامج بيوافق على حسابك قبل ما البرنامج يفتح.", "The first time you sign in, the app owner approves your account before the app opens.") + '</p>' +
      '<p class="n" style="margin-top:12px;font-size:12.5px">' + T("بنستخدم حساب جوجل للدخول بس، ومش بنبعت إيميلات ولا منشورات.", "Google is only used to sign in. No emails or posts.") + '</p>' +
      '</div>';
  }

  function injectAuth(){
    if(!ready){
      if(!SESSION) loginScreen();
      return;
    }
    loginScreen();
  }

  function cloudCard(){
    var signed = !!uid;
    var html = '<div class="setbox" id="yncloud"><h3>' + T("الحفظ على السحابة", "Cloud save") + '</h3>';
    if(signed){
      var who = gEmail || gName || "";
      html += '<p class="gst" id="yncloudst"></p>' +
        '<p class="n">' + T("مسجل بحساب: ", "Signed in as: ") + '<b dir="ltr">' + esc(who) + '</b>' +
        (isAdmin ? ' ' + (window.YNB ? YNB.el("star_black", 16) : '') + ' <span class="n">' + T("مسؤول البرنامج", "App admin") + '</span>' : '') +
        (chipBadgeId() && window.YNB ? ' ' + YNB.el(chipBadgeId(), 16) : '') + '</p>' +
        '<p class="n">' + T("تقدّمك محفوظ على السيرفر، ولو غيّرت الجهاز سجّل بنفس الحساب وهتلاقيه.", "Your progress is saved on the server. On another device, sign in with the same account and it is there.") + '</p>' +
        '<div class="v-btns"><button class="v-btn gh" onclick="YNCloud.syncNow()">' + T("حفظ دلوقتي", "Save now") + '</button>' +
        '<button class="v-btn gh" onclick="YNCloud.signOut()">' + T("فصل الحساب", "Disconnect account") + '</button></div>';
    } else {
      html += '<p class="n">' + T("سجّل بحساب جوجل عشان تقدّمك يتحفظ على السيرفر وتفتحه من أي جهاز. البرنامج بيفضل شغال من غير حساب، بس التقدم ساعتها على الجهاز بس.", "Sign in with Google so your progress is saved on the server and opens on any device. The app keeps working without an account, but then progress stays on this device.") + '</p>' +
        '<button type="button" class="gbtn" onclick="YNCloud.signIn(\'google\')">' + GICON + '<span>' + T("الدخول بحساب جوجل", "Continue with Google") + '</span></button>';
    }
    return html + '</div>';
  }

  function contactCard(){
    return '<div class="setbox" id="yncontact"><h3>' + T("تواصل مع المطور", "Contact the developer") + '</h3>' +
      '<p class="n">' + T("لو في مشكلة، اقتراح، أو حابب تضيف مادة — كلّمنا على واتساب.", "For a problem, an idea, or a subject you want added, message us on WhatsApp.") + '</p>' +
      '<div class="v-btns" style="display:flex;flex-wrap:wrap;gap:8px">' +
        '<a class="v-btn gh" style="display:inline-flex;align-items:center;gap:6px;text-decoration:none" href="https://wa.me/201065072820" target="_blank" rel="noopener">' +
          T("واتساب", "WhatsApp") + ' · <bdi dir="ltr">01065072820</bdi></a>' +
      '</div>' +
      '</div>';
  }

  function badgeCard(){
    if(!SESSION || SESSION === "guest") return "";
    var cur = chipBadgeId();
    var html = '<div class="setbox" id="ynbadge" data-vip="' + vipRankOf() + '" data-cur="' + esc(cur) + '"><h3>' + T("شارتي جنب الاسم", "My name badge") + '</h3>' +
      '<p class="n">' + T("اختار الشارة اللي تظهر جنب اسمك. تقدر تغيّرها في أي وقت.", "Pick the badge shown next to your name. You can change it any time.") + '</p>';
    var vipLvl = vipRankOf();
    var groups = [];
    if(vipLvl) groups.push(["vip", T("VIP", "VIP")]);
    groups = groups.concat([
      ["legendary", T("أسطوري", "Legendary")],
      ["rare", T("نادر", "Rare")],
      ["common", T("عادي", "Common")]
    ]);
    (window.YNB ? groups : []).forEach(function(g){
      var items = YNB.group(g[0]);
      if(g[0] === "vip") items = items.filter(function(b){ return YNB.vipRank(b.id) <= vipLvl; });
      if(!items.length) return;
      html += '<div class="ynbgroup"><span class="ynbgtag ' + g[0] + '">' + g[1] + '</span><div class="ynbgrid">';
      items.forEach(function(b){
        html += '<button type="button" class="ynbcell' + (b.id === cur ? ' on' : '') + '" data-badge="' + b.id + '" title="' + esc(b.ar) + '" onclick="YNCloud.setBadge(\'' + b.id + '\')">' + YNB.el(b.id, 34) + '</button>';
      });
      html += '</div></div>';
    });
    html += '</div>' +
      '<p class="n" id="ynbadgecur" style="margin-top:8px">' + T("شارتك دلوقتي: ", "Current badge: ") +
      (cur && window.YNB ? YNB.el(cur, 16) + ' ' + esc(YNB.label(cur)) : T("من غير شارة", "none")) + '</p>' +
      '<div class="v-btns"><button class="v-btn gh" onclick="YNCloud.setBadge(\'\')">' + T("شيل الشارة", "Remove badge") + '</button></div>' +
      '</div>';
    return html;
  }

  function setBadge(id){
    id = String(id || "");
    if(id && !(window.YNB && YNB.has(id))) return;
    if(id && YNB.isVip(id) && !vipAllows(id)) return;
    var u = usersAll();
    var rec = u[SESSION] || {};
    rec.badge = id;
    rec.badgeAt = Date.now();
    u[SESSION] = rec;
    saveUsers(u);
    try{ paintAvatar(); }catch(e){}
    var cur = document.getElementById("ynbadgecur");
    if(cur) cur.innerHTML = T("شارتك دلوقتي: ", "Current badge: ") + (id && window.YNB ? YNB.el(id, 16) + ' ' + esc(YNB.label(id)) : T("من غير شارة", "none"));
    var grid = document.querySelector("#ynbadge .ynbgrid");
    if(grid){
      Array.prototype.forEach.call(grid.querySelectorAll(".ynbcell"), function(c){
        c.className = "ynbcell" + (c.getAttribute("data-badge") === id ? " on" : "");
      });
    }
    pushNow("quiet");
  }

  function ensureBadgeCard(){
    try{
      if(!document.getElementById("yncloud")) return;
      if(!SESSION || SESSION === "guest") return;
      var old = document.getElementById("ynbadge");
      var lvl = String(vipRankOf()), cur = chipBadgeId();
      if(old){
        if(old.getAttribute("data-vip") === lvl && old.getAttribute("data-cur") === cur) return;
        old.parentNode.removeChild(old);
      }
      document.getElementById("yncloud").insertAdjacentHTML("afterend", badgeCard());
    }catch(e){}
  }

  function onSettingsPage(box){
    try{
      var h3s = box.querySelectorAll(".setbox h3");
      for(var i=0;i<h3s.length;i++){
        var t = (h3s[i].textContent||"");
        if(t.indexOf("اللغة")>=0 || t.indexOf("المظهر")>=0 || t.indexOf("بياناتك")>=0 ||
           t.indexOf("Language")>=0 || t.indexOf("Appearance")>=0 || t.indexOf("Your data")>=0) return true;
      }
    }catch(e){}
    return false;
  }
  function stripCards(){
    try{
      var box = document.getElementById("app");
      if(!box || onSettingsPage(box)) return;
      ["yncloud","ynbadge","yncontact"].forEach(function(id){
        var el = document.getElementById(id);
        if(el && el.parentNode) el.parentNode.removeChild(el);
      });
    }catch(e){}
  }


    function injectSettings(){
    var box = document.getElementById("app");
    if(!box || document.getElementById("yncloud")) return;
    if(!onSettingsPage(box)) return;
    var first = box.querySelector(".setbox");
    /* كارت الحساب القديم (اسم المستخدم) مالوش لازمة بعد جوجل */
    if(first && uid && /اسم المستخدم/.test(first.textContent || "")) first.remove();
    var h1 = box.querySelector("h1");
    if(h1) h1.insertAdjacentHTML("afterend", cloudCard() + badgeCard());
    else box.insertAdjacentHTML("afterbegin", cloudCard() + badgeCard());
    box.insertAdjacentHTML("beforeend", contactCard());
    paintStatus();
  }

  /* ---------- التهيئة ---------- */
  /* ---------- موافقة صاحب البرنامج على الدخول ---------- */
  function gateScreenHTML(kind){
    if(kind === "rejected"){
      return '<div style="font-size:46px;line-height:1">🚫</div>' +
        '<h2 style="margin:0;font-size:22px">' + T("طلب الدخول اترفض","Your request was declined") + '</h2>' +
        '<p style="margin:0;opacity:.85;max-width:380px;line-height:1.9">' +
        T("مقدرناش نوافق على حسابك. لو في مشكلة أو حابب تسأل، كلّم صاحب البرنامج على واتساب.",
          "We could not approve your account. If this is a mistake, contact the app owner on WhatsApp.") + '</p>' +
        '<div id="ynreapplymsg" style="min-height:0;font-size:13px;opacity:.85;max-width:360px;line-height:1.8"></div>' +
        '<button type="button" id="ynreapplybtn" onclick="YNCloud.reapply()" style="padding:12px 22px;border-radius:12px;border:0;background:#ffd76a;color:#2a1c00;font-weight:800;font-size:15px;cursor:pointer">' +
        T("قدّم تاني","Apply again") + '</button>' +
        '<a href="https://wa.me/201065072820" target="_blank" rel="noopener" style="display:inline-block;padding:12px 20px;border-radius:12px;background:#25D366;color:#06281a;font-weight:800;text-decoration:none">' +
        T("كلّم صاحب البرنامج على واتساب","Contact the owner on WhatsApp") + '</a>' +
        '<button type="button" onclick="YNCloud.signOut()" style="padding:10px 18px;border-radius:12px;border:1px solid rgba(255,255,255,.35);background:transparent;color:#fff;font-size:14px;cursor:pointer">' +
        T("تسجيل الخروج","Sign out") + '</button>';
    }
    return '<div style="font-size:46px;line-height:1">⏳</div>' +
      '<h2 style="margin:0;font-size:22px">' + T("حسابك مستني موافقة صاحب البرنامج","Waiting for the owner to approve your account") + '</h2>' +
      '<p style="margin:0;opacity:.85;max-width:390px;line-height:1.9">' +
      T("حسابك اتسجل، وباقي موافقة صاحب البرنامج. أول ما يوافق، البرنامج هيفتح لوحده — مش محتاج تعمل حاجة.",
        "Your account is registered and waiting for the owner to approve it. As soon as it is approved the app opens by itself.") + '</p>' +
      (gEmail ? '<p style="margin:0;font-size:13px;opacity:.65" dir="ltr">' + esc(gEmail) + '</p>' : '') +
      '<button type="button" onclick="YNCloud.signOut()" style="padding:10px 18px;border-radius:12px;border:1px solid rgba(255,255,255,.35);background:transparent;color:#fff;font-size:14px;cursor:pointer">' +
      T("تسجيل الخروج","Sign out") + '</button>';
  }
  /* ---------- إعادة التقديم بعد الرفض (مرة كل 24 ساعة) ---------- */
  var REAPPLY_WAIT = 24 * 3600 * 1000;
  function reapplyLeft(){
    var rec = myRec();
    var last = rec.lastApply || 0;
    if(!last) return 0;
    var left = (last + REAPPLY_WAIT) - now();
    return left > 0 ? left : 0;
  }
  function reapplyHint(){
    var left = reapplyLeft();
    if(left <= 0) return "";
    var h = Math.ceil(left / 3600000);
    return T("تقدّمت قبل كده قريب. تقدر تقدّم تاني بعد حوالي " + h + " ساعة.",
             "You applied recently. You can apply again in about " + h + " hour(s).");
  }
  function paintReapply(){
    try{
      var m = document.getElementById("ynreapplymsg");
      if(m) m.textContent = reapplyHint();
    }catch(e){}
  }
  function reapply(){
    if(approval !== "rejected" || !uid) return;
    var left = reapplyLeft();
    if(left > 0){ paintReapply(); return; }
    var btn = document.getElementById("ynreapplybtn");
    if(btn){ btn.disabled = true; btn.style.opacity = ".6"; }
    var msg = document.getElementById("ynreapplymsg");
    if(msg) msg.textContent = T("بيتبعت…", "Sending…");
    docRef().update({ status: "pending", lastApply: now() }).then(function(){
      approval = "pending";
      paintGate();
    }).catch(function(err){
      if(btn){ btn.disabled = false; btn.style.opacity = ""; }
      var c = (err && err.code) || "";
      if(msg) msg.textContent = (c.indexOf("permission-denied") >= 0)
        ? T("مقدرناش نبعت الطلب دلوقتي — جرّب تاني بعد شوية.", "Could not send the request right now. Try again later.")
        : T("حصلت مشكلة في الإرسال. جرّب تاني.", "Something went wrong. Try again.");
    });
  }

  function paintGate(){
    try{
      var el = document.getElementById("yngate");
      if(approval === "approved" || approval === "unknown"){
        if(el && el.parentNode) el.parentNode.removeChild(el);
        return;
      }
      if(!el){
        el = document.createElement("div");
        el.id = "yngate";
        el.style.cssText = "position:fixed;inset:0;z-index:99998;background:#0A2440;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;font-family:system-ui,Tahoma,sans-serif";
        document.body.appendChild(el);
      }
      if(el.getAttribute("data-kind") !== approval){
        el.setAttribute("data-kind", approval);
        el.innerHTML = gateScreenHTML(approval);
      }
      if(approval === "rejected") paintReapply();
    }catch(e){}
  }
  function openApp(){
    try{ home(); }catch(e){ if(window.console) console.error("YN home failed: " + (e && e.message)); }
    checkAdmin();
    pushNow("quiet");
  }
  function watchGate(ref){
    if(gateUnsub) return;
    try{
      gateUnsub = ref.onSnapshot(function(snap){
        var d = snap.exists ? (snap.data() || {}) : {};
        if(d.banned === true){ lockAccount(); }
        else { unlockAccount(); }
        var st = snap.exists ? (d.status || "approved") : "pending";
        if(st === approval) return;
        var was = approval;
        approval = st;
        paintGate();
        if(approval === "approved"){ if(was !== "approved") openApp(); }
      }, function(){});
    }catch(e){}
  }
  function startGate(user){
    approval = "unknown";
    if(isAdmin){ approval = "approved"; openApp(); return; }
    var ref = docRef();
    var prov = "";
    try{ prov = (user.providerData && user.providerData[0] && user.providerData[0].providerId) || ""; }catch(e){}
    ref.get().then(function(snap){
      if(!snap.exists){
        return ref.set({
          v: 1, name: gName || "", email: gEmail || "", photo: user.photoURL || "",
          provider: prov, createdAt: now(), status: "pending", lastApply: now(), banned: false, vip: "", badge: "",
          _srv: firebase.firestore.FieldValue.serverTimestamp()
        }).then(function(){ return { status: "pending" }; });
      }
      var d = snap.data() || {};
      return { status: d.status || "approved" };
    }).then(function(res){
      approval = res.status;
      if(approval === "approved"){ openApp(); }
      else { paintGate(); }
      watchGate(ref);   /* نفضل سامعين التغيير عشان لو اتوقف بعدين يتقفل فورًا */
    }).catch(function(){
      /* لو مقدرناش نقرأ (نت واقف) نفتح البرنامج بالبيانات المحلية بدل ما نقفله */
      approval = "approved"; openApp();
    });
  }

  function init(){
    if(typeof firebase === "undefined" || !firebase.initializeApp){ return; }
    if(!FBCFG.apiKey || FBCFG.apiKey.indexOf("__") === 0){ return; }
    try{
      app = firebase.apps && firebase.apps.length ? firebase.app() : firebase.initializeApp(FBCFG);
      auth = firebase.auth();
      db = firebase.firestore();
      try{
        db.enablePersistence({ synchronizeTabs: true }).catch(function(){});
      }catch(e){}
      ready = true;
    }catch(e){ return; }

    auth.onAuthStateChanged(function(user){
      if(!user){ uid = null; gEmail = ""; gName = ""; setStatus("off"); return; }
      uid = user.uid;
      gEmail = user.email || "";
      gName = user.displayName || "";
      if(SESSION !== "g_" + user.uid){ enterCloud(user); }
      else { checkAdmin(); startGate(user); }
    });
    try{
      auth.getRedirectResult().then(function(res){
        var tried = false;
        try{ tried = sessionStorage.getItem("yn_auth_redirect") === "1"; }catch(e){}
        if(!res || !res.user){
          if(tried){
            lastAuthErr = "redirect-returned-empty";
            setTimeout(function(){ paintAuthErr(); }, 1200);
          }
        }else{
          try{ sessionStorage.removeItem("yn_auth_redirect"); }catch(e){}
          lastAuthErr = "";
        }
      }).catch(function(err){
        lastAuthErr = (err && err.code) || "redirect-failed";
        setTimeout(function(){ paintAuthErr(); }, 1200);
      });
    }catch(e){}

    /* إعادة رسم صفحة الدخول عشان يظهر زرار جوجل */
    if(!SESSION){
      try{ authPage("login"); }catch(e){}
    }
    if(document.getElementById("yncloud")) paintStatus();
    try{ paintAvatar(); }catch(e){}
    /* الكروت بتتحقن تاني لو الصفحة اترسمت قبل ما الجلسة تتحمّل */
    setInterval(function(){ try{ stripCards(); injectSettings(); paintStatus(); paintAvatar(); paintGate(); }catch(e){} }, 1200);
    setTimeout(function(){ try{ checkAdmin(); }catch(e){} }, 1500);

    window.addEventListener("online", function(){ if(uid) scheduleSync(); });
    window.addEventListener("offline", function(){ if(uid) setStatus("offline"); });
    document.addEventListener("visibilitychange", function(){
      if(document.visibilityState === "hidden" && uid) pushNow("quiet");
    });
    setInterval(function(){
      if(!uid || !ready) return;
      heartbeat();
      if(snapKey(currentSnap()) !== lastSnap && !busy) pushNow("quiet");
    }, 60000);
    heartbeat();
  }

  /* ---------- الوجود (lastSeen) والحظر ---------- */
  function lockAccount(){
    if(document.getElementById("ynlock")) return;
    var d = document.createElement("div");
    d.id = "ynlock";
    d.style.cssText = "position:fixed;inset:0;z-index:99999;background:#0A2440;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;text-align:center;font-family:system-ui,Tahoma,sans-serif";
    d.innerHTML = '<div style="font-size:44px">🚫</div>' +
      '<h2 style="margin:0;font-size:22px">' + T("الحساب متوقف", "Account suspended") + '</h2>' +
      '<p style="margin:0;opacity:.85;max-width:360px;line-height:1.8">' +
      T("تم إيقاف حسابك من إدارة البرنامج. كلّم المسؤول لو في مشكلة.", "Your account was suspended by the app admin. Contact the admin if this is a mistake.") + '</p>';
    document.body.appendChild(d);
  }

  function unlockAccount(){
    try{ var el = document.getElementById("ynlock"); if(el && el.parentNode) el.parentNode.removeChild(el); }catch(e){}
  }

  function heartbeat(){
    if(!ready || !uid || !auth || !auth.currentUser) return;
    if(approval !== "approved") return;
    if(!navigator.onLine) return;
    try{
      db.collection("users").doc(uid).update({
        lastSeen: firebase.firestore.FieldValue.serverTimestamp(),
        doneCount: Object.keys(DONE).filter(function(k){ return DONE[k]; }).length
      }).catch(function(err){
        var c = (err && err.code) || "";
        if(c.indexOf("permission-denied") >= 0) lockAccount();
      });
    }catch(e){}
  }

  /* ---------- ربط الأحداث ---------- */
  function wrap(){
    var _authPage = authPage;
    authPage = function(mode){ _authPage(mode); injectAuth(); };

    var _settings = settings;
    settings = function(){ _settings.apply(null, arguments); injectSettings(); };

    var _saveProg = saveProg;
    saveProg = function(){ var r = _saveProg.apply(null, arguments); scheduleSync(); return r; };

    var _saveUsers = saveUsers;
    saveUsers = function(){ var r = _saveUsers.apply(null, arguments); scheduleSync(); return r; };

    var _cfgSet = cfgSet;
    cfgSet = function(){ var r = _cfgSet.apply(null, arguments); scheduleSync(); return r; };

    var _todaySave = todaySave;
    todaySave = function(){ var r = _todaySave.apply(null, arguments); scheduleSync(); return r; };

    var _home = home;
    home = function(){ var r = _home.apply(null, arguments); try{ paintAvatar(); }catch(e){} return r; };

    if(typeof render === "function"){
      var _render = render;
      render = function(){ var r = _render.apply(null, arguments); try{ paintAvatar(); }catch(e){} return r; };
    }

    var _signOut = signOut;
    signOut = function(){ cloudSignOut(); return _signOut.apply(null, arguments); };
  }

  window.YNCloud = {
    signIn: signIn,
    signOut: function(){
      cloudSignOut();
      if(typeof settings === "function" && SESSION){ settings(); }
      else { try{ authPage("login"); }catch(e){} }
    },
    syncNow: function(){ pushNow(); },
    setBadge: setBadge,
    _gatePreview: function(kind){ approval = kind; paintGate(); },
    reapply: reapply,
    _gateState: function(){ return approval; },
    status: function(){ return { ready: ready, uid: uid, status: status, email: gEmail, lastSyncAt: lastSyncAt }; },
    _merge: mergeData,
    _snap: currentSnap
  };

  function boot(){
    wrap();
    var go = function(){ init(); };
    if(document.readyState === "loading") document.addEventListener("DOMContentLoaded", go);
    else go();
  }
  boot();
})();
