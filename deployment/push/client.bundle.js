var Ze=()=>{};var tt=function(e){let t=[],n=0;for(let r=0;r<e.length;r++){let i=e.charCodeAt(r);i<128?t[n++]=i:i<2048?(t[n++]=i>>6|192,t[n++]=i&63|128):(i&64512)===55296&&r+1<e.length&&(e.charCodeAt(r+1)&64512)===56320?(i=65536+((i&1023)<<10)+(e.charCodeAt(++r)&1023),t[n++]=i>>18|240,t[n++]=i>>12&63|128,t[n++]=i>>6&63|128,t[n++]=i&63|128):(t[n++]=i>>12|224,t[n++]=i>>6&63|128,t[n++]=i&63|128)}return t},yn=function(e){let t=[],n=0,r=0;for(;n<e.length;){let i=e[n++];if(i<128)t[r++]=String.fromCharCode(i);else if(i>191&&i<224){let o=e[n++];t[r++]=String.fromCharCode((i&31)<<6|o&63)}else if(i>239&&i<365){let o=e[n++],s=e[n++],c=e[n++],f=((i&7)<<18|(o&63)<<12|(s&63)<<6|c&63)-65536;t[r++]=String.fromCharCode(55296+(f>>10)),t[r++]=String.fromCharCode(56320+(f&1023))}else{let o=e[n++],s=e[n++];t[r++]=String.fromCharCode((i&15)<<12|(o&63)<<6|s&63)}}return t.join("")},nt={byteToCharMap_:null,charToByteMap_:null,byteToCharMapWebSafe_:null,charToByteMapWebSafe_:null,ENCODED_VALS_BASE:"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789",get ENCODED_VALS(){return this.ENCODED_VALS_BASE+"+/="},get ENCODED_VALS_WEBSAFE(){return this.ENCODED_VALS_BASE+"-_."},HAS_NATIVE_SUPPORT:typeof atob=="function",encodeByteArray(e,t){if(!Array.isArray(e))throw Error("encodeByteArray takes an array as a parameter");this.init_();let n=t?this.byteToCharMapWebSafe_:this.byteToCharMap_,r=[];for(let i=0;i<e.length;i+=3){let o=e[i],s=i+1<e.length,c=s?e[i+1]:0,f=i+2<e.length,a=f?e[i+2]:0,z=o>>2,$=(o&3)<<4|c>>4,K=(c&15)<<2|a>>6,q=a&63;f||(q=64,s||(K=64)),r.push(n[z],n[$],n[K],n[q])}return r.join("")},encodeString(e,t){return this.HAS_NATIVE_SUPPORT&&!t?btoa(e):this.encodeByteArray(tt(e),t)},decodeString(e,t){return this.HAS_NATIVE_SUPPORT&&!t?atob(e):yn(this.decodeStringToByteArray(e,t))},decodeStringToByteArray(e,t){this.init_();let n=t?this.charToByteMapWebSafe_:this.charToByteMap_,r=[];for(let i=0;i<e.length;){let o=n[e.charAt(i++)],c=i<e.length?n[e.charAt(i)]:0;++i;let a=i<e.length?n[e.charAt(i)]:64;++i;let $=i<e.length?n[e.charAt(i)]:64;if(++i,o==null||c==null||a==null||$==null)throw new pe;let K=o<<2|c>>4;if(r.push(K),a!==64){let q=c<<4&240|a>>2;if(r.push(q),$!==64){let wn=a<<6&192|$;r.push(wn)}}}return r},init_(){if(!this.byteToCharMap_){this.byteToCharMap_={},this.charToByteMap_={},this.byteToCharMapWebSafe_={},this.charToByteMapWebSafe_={};for(let e=0;e<this.ENCODED_VALS.length;e++)this.byteToCharMap_[e]=this.ENCODED_VALS.charAt(e),this.charToByteMap_[this.byteToCharMap_[e]]=e,this.byteToCharMapWebSafe_[e]=this.ENCODED_VALS_WEBSAFE.charAt(e),this.charToByteMapWebSafe_[this.byteToCharMapWebSafe_[e]]=e,e>=this.ENCODED_VALS_BASE.length&&(this.charToByteMap_[this.ENCODED_VALS_WEBSAFE.charAt(e)]=e,this.charToByteMapWebSafe_[this.ENCODED_VALS.charAt(e)]=e)}}},pe=class extends Error{constructor(){super(...arguments),this.name="DecodeBase64StringError"}},En=function(e){let t=tt(e);return nt.encodeByteArray(t,!0)},ge=function(e){return En(e).replace(/\./g,"")},rt=function(e){try{return nt.decodeString(e,!0)}catch(t){console.error("base64Decode failed: ",t)}return null};function _n(){if(typeof self<"u")return self;if(typeof window<"u")return window;if(typeof global<"u")return global;throw new Error("Unable to locate global object.")}var In=()=>_n().__FIREBASE_DEFAULTS__,Sn=()=>{if(typeof process>"u"||typeof process.env>"u")return;let e=process.env.__FIREBASE_DEFAULTS__;if(e)return JSON.parse(e)},vn=()=>{if(typeof document>"u")return;let e;try{e=document.cookie.match(/__FIREBASE_DEFAULTS__=([^;]+)/)}catch{return}let t=e&&rt(e[1]);return t&&JSON.parse(t)},An=()=>{try{return Ze()||In()||Sn()||vn()}catch(e){console.info(`Unable to get __FIREBASE_DEFAULTS__ due to: ${e}`);return}};var be=()=>An()?.config;var G=class{constructor(){this.reject=()=>{},this.resolve=()=>{},this.promise=new Promise((t,n)=>{this.resolve=t,this.reject=n})}wrapCallback(t){return(n,r)=>{n?this.reject(n):this.resolve(r),typeof t=="function"&&(this.promise.catch(()=>{}),t.length===1?t(n):t(n,r))}}};function J(){try{return typeof indexedDB=="object"}catch{return!1}}function Y(){return new Promise((e,t)=>{try{let n=!0,r="validate-browser-context-for-indexeddb-analytics-module",i=self.indexedDB.open(r);i.onsuccess=()=>{i.result.close(),n||self.indexedDB.deleteDatabase(r),e(!0)},i.onupgradeneeded=()=>{n=!1},i.onerror=()=>{t(i.error?.message||"")}}catch(n){t(n)}})}function it(){return!(typeof navigator>"u"||!navigator.cookieEnabled)}var Tn="FirebaseError",w=class e extends Error{constructor(t,n,r){super(n),this.code=t,this.customData=r,this.name=Tn,Object.setPrototypeOf(this,e.prototype),Error.captureStackTrace&&Error.captureStackTrace(this,y.prototype.create)}},y=class{constructor(t,n,r){this.service=t,this.serviceName=n,this.errors=r}create(t,...n){let r=n[0]||{},i=`${this.service}/${t}`,o=this.errors[t],s=o?Cn(o,r):"Error",c=`${this.serviceName}: ${s} (${i}).`;return new w(i,c,r)}};function Cn(e,t){try{let n=0,r="";for(;n<e.length;){let i=e.indexOf("{$",n);if(i===-1){r+=e.substring(n);break}let o=e.indexOf("}",i+2);if(o===-1){r+=e.substring(n);break}let s=e.substring(i+2,o),c=t[s];r+=e.substring(n,i)+(c!=null?String(c):`<${s}?>`),n=o+1}return r}catch{return e}}function Q(e,t){if(e===t)return!0;let n=Object.keys(e),r=Object.keys(t);for(let i of n){if(!r.includes(i))return!1;let o=e[i],s=t[i];if(et(o)&&et(s)){if(!Q(o,s))return!1}else if(o!==s)return!1}for(let i of r)if(!n.includes(i))return!1;return!0}function et(e){return e!==null&&typeof e=="object"}var po=14400*1e3;function me(e){return e&&e._delegate?e._delegate:e}var h=class{constructor(t,n,r){this.name=t,this.instanceFactory=n,this.type=r,this.multipleInstances=!1,this.serviceProps={},this.instantiationMode="LAZY",this.onInstanceCreated=null}setInstantiationMode(t){return this.instantiationMode=t,this}setMultipleInstances(t){return this.multipleInstances=t,this}setServiceProps(t){return this.serviceProps=t,this}setInstanceCreatedCallback(t){return this.onInstanceCreated=t,this}};var A="[DEFAULT]";var we=class{constructor(t,n){this.name=t,this.container=n,this.component=null,this.instances=new Map,this.instancesDeferred=new Map,this.instancesOptions=new Map,this.onInitCallbacks=new Map}get(t){let n=this.normalizeInstanceIdentifier(t);if(!this.instancesDeferred.has(n)){let r=new G;if(this.instancesDeferred.set(n,r),this.isInitialized(n)||this.shouldAutoInitialize())try{let i=this.getOrInitializeService({instanceIdentifier:n});i&&r.resolve(i)}catch{}}return this.instancesDeferred.get(n).promise}getImmediate(t){let n=this.normalizeInstanceIdentifier(t?.identifier),r=t?.optional??!1;if(this.isInitialized(n)||this.shouldAutoInitialize())try{return this.getOrInitializeService({instanceIdentifier:n})}catch(i){if(r)return null;throw i}else{if(r)return null;throw Error(`Service ${this.name} is not available`)}}getComponent(){return this.component}setComponent(t){if(t.name!==this.name)throw Error(`Mismatching Component ${t.name} for Provider ${this.name}.`);if(this.component)throw Error(`Component for ${this.name} has already been provided`);if(this.component=t,!!this.shouldAutoInitialize()){if(kn(t))try{this.getOrInitializeService({instanceIdentifier:A})}catch{}for(let[n,r]of this.instancesDeferred.entries()){let i=this.normalizeInstanceIdentifier(n);try{let o=this.getOrInitializeService({instanceIdentifier:i});r.resolve(o)}catch{}}}}clearInstance(t=A){this.instancesDeferred.delete(t),this.instancesOptions.delete(t),this.instances.delete(t)}async delete(){let t=Array.from(this.instances.values());await Promise.all([...t.filter(n=>"INTERNAL"in n).map(n=>n.INTERNAL.delete()),...t.filter(n=>"_delete"in n).map(n=>n._delete())])}isComponentSet(){return this.component!=null}isInitialized(t=A){return this.instances.has(t)}getOptions(t=A){return this.instancesOptions.get(t)||{}}initialize(t={}){let{options:n={}}=t,r=this.normalizeInstanceIdentifier(t.instanceIdentifier);if(this.isInitialized(r))throw Error(`${this.name}(${r}) has already been initialized`);if(!this.isComponentSet())throw Error(`Component ${this.name} has not been registered yet`);let i=this.getOrInitializeService({instanceIdentifier:r,options:n});for(let[o,s]of this.instancesDeferred.entries()){let c=this.normalizeInstanceIdentifier(o);r===c&&s.resolve(i)}return i}onInit(t,n){let r=this.normalizeInstanceIdentifier(n),i=this.onInitCallbacks.get(r)??new Set;i.add(t),this.onInitCallbacks.set(r,i);let o=this.instances.get(r);return o&&t(o,r),()=>{i.delete(t)}}invokeOnInitCallbacks(t,n){let r=this.onInitCallbacks.get(n);if(r)for(let i of r)try{i(t,n)}catch{}}getOrInitializeService({instanceIdentifier:t,options:n={}}){let r=this.instances.get(t);if(!r&&this.component&&(r=this.component.instanceFactory(this.container,{instanceIdentifier:Dn(t),options:n}),this.instances.set(t,r),this.instancesOptions.set(t,n),this.invokeOnInitCallbacks(r,t),this.component.onInstanceCreated))try{this.component.onInstanceCreated(this.container,t,r)}catch{}return r||null}normalizeInstanceIdentifier(t=A){return this.component?this.component.multipleInstances?t:A:t}shouldAutoInitialize(){return!!this.component&&this.component.instantiationMode!=="EXPLICIT"}};function Dn(e){return e===A?void 0:e}function kn(e){return e.instantiationMode==="EAGER"}var X=class{constructor(t){this.name=t,this.providers=new Map}addComponent(t){let n=this.getProvider(t.name);if(n.isComponentSet())throw new Error(`Component ${t.name} has already been registered with ${this.name}`);n.setComponent(t)}addOrOverwriteComponent(t){this.getProvider(t.name).isComponentSet()&&this.providers.delete(t.name),this.addComponent(t)}getProvider(t){if(this.providers.has(t))return this.providers.get(t);let n=new we(t,this);return this.providers.set(t,n),n}getProviders(){return Array.from(this.providers.values())}};var On=[],u;(function(e){e[e.DEBUG=0]="DEBUG",e[e.VERBOSE=1]="VERBOSE",e[e.INFO=2]="INFO",e[e.WARN=3]="WARN",e[e.ERROR=4]="ERROR",e[e.SILENT=5]="SILENT"})(u||(u={}));var Rn={debug:u.DEBUG,verbose:u.VERBOSE,info:u.INFO,warn:u.WARN,error:u.ERROR,silent:u.SILENT},Nn=u.INFO,xn={[u.DEBUG]:"log",[u.VERBOSE]:"log",[u.INFO]:"info",[u.WARN]:"warn",[u.ERROR]:"error"},Mn=(e,t,...n)=>{if(t<e.logLevel)return;let r=new Date().toISOString(),i=xn[t];if(i)console[i](`[${r}]  ${e.name}:`,...n);else throw new Error(`Attempted to log a message with an invalid logType (value: ${t})`)},Z=class{constructor(t){this.name=t,this._logLevel=Nn,this._logHandler=Mn,this._userLogHandler=null,On.push(this)}get logLevel(){return this._logLevel}set logLevel(t){if(!(t in u))throw new TypeError(`Invalid value "${t}" assigned to \`logLevel\``);this._logLevel=t}setLogLevel(t){this._logLevel=typeof t=="string"?Rn[t]:t}get logHandler(){return this._logHandler}set logHandler(t){if(typeof t!="function")throw new TypeError("Value assigned to `logHandler` must be a function");this._logHandler=t}get userLogHandler(){return this._userLogHandler}set userLogHandler(t){this._userLogHandler=t}debug(...t){this._userLogHandler&&this._userLogHandler(this,u.DEBUG,...t),this._logHandler(this,u.DEBUG,...t)}log(...t){this._userLogHandler&&this._userLogHandler(this,u.VERBOSE,...t),this._logHandler(this,u.VERBOSE,...t)}info(...t){this._userLogHandler&&this._userLogHandler(this,u.INFO,...t),this._logHandler(this,u.INFO,...t)}warn(...t){this._userLogHandler&&this._userLogHandler(this,u.WARN,...t),this._logHandler(this,u.WARN,...t)}error(...t){this._userLogHandler&&this._userLogHandler(this,u.ERROR,...t),this._logHandler(this,u.ERROR,...t)}};var Bn=(e,t)=>t.some(n=>e instanceof n),ot,st;function Pn(){return ot||(ot=[IDBDatabase,IDBObjectStore,IDBIndex,IDBCursor,IDBTransaction])}function Fn(){return st||(st=[IDBCursor.prototype.advance,IDBCursor.prototype.continue,IDBCursor.prototype.continuePrimaryKey])}var at=new WeakMap,Ee=new WeakMap,ct=new WeakMap,ye=new WeakMap,Ie=new WeakMap;function Ln(e){let t=new Promise((n,r)=>{let i=()=>{e.removeEventListener("success",o),e.removeEventListener("error",s)},o=()=>{n(p(e.result)),i()},s=()=>{r(e.error),i()};e.addEventListener("success",o),e.addEventListener("error",s)});return t.then(n=>{n instanceof IDBCursor&&at.set(n,e)}).catch(()=>{}),Ie.set(t,e),t}function $n(e){if(Ee.has(e))return;let t=new Promise((n,r)=>{let i=()=>{e.removeEventListener("complete",o),e.removeEventListener("error",s),e.removeEventListener("abort",s)},o=()=>{n(),i()},s=()=>{r(e.error||new DOMException("AbortError","AbortError")),i()};e.addEventListener("complete",o),e.addEventListener("error",s),e.addEventListener("abort",s)});Ee.set(e,t)}var _e={get(e,t,n){if(e instanceof IDBTransaction){if(t==="done")return Ee.get(e);if(t==="objectStoreNames")return e.objectStoreNames||ct.get(e);if(t==="store")return n.objectStoreNames[1]?void 0:n.objectStore(n.objectStoreNames[0])}return p(e[t])},set(e,t,n){return e[t]=n,!0},has(e,t){return e instanceof IDBTransaction&&(t==="done"||t==="store")?!0:t in e}};function ft(e){_e=e(_e)}function Hn(e){return e===IDBDatabase.prototype.transaction&&!("objectStoreNames"in IDBTransaction.prototype)?function(t,...n){let r=e.call(ee(this),t,...n);return ct.set(r,t.sort?t.sort():[t]),p(r)}:Fn().includes(e)?function(...t){return e.apply(ee(this),t),p(at.get(this))}:function(...t){return p(e.apply(ee(this),t))}}function jn(e){return typeof e=="function"?Hn(e):(e instanceof IDBTransaction&&$n(e),Bn(e,Pn())?new Proxy(e,_e):e)}function p(e){if(e instanceof IDBRequest)return Ln(e);if(ye.has(e))return ye.get(e);let t=jn(e);return t!==e&&(ye.set(e,t),Ie.set(t,e)),t}var ee=e=>Ie.get(e);function T(e,t,{blocked:n,upgrade:r,blocking:i,terminated:o}={}){let s=indexedDB.open(e,t),c=p(s);return r&&s.addEventListener("upgradeneeded",f=>{r(p(s.result),f.oldVersion,f.newVersion,p(s.transaction),f)}),n&&s.addEventListener("blocked",f=>n(f.oldVersion,f.newVersion,f)),c.then(f=>{o&&f.addEventListener("close",()=>o()),i&&f.addEventListener("versionchange",a=>i(a.oldVersion,a.newVersion,a))}).catch(()=>{}),c}function H(e,{blocked:t}={}){let n=indexedDB.deleteDatabase(e);return t&&n.addEventListener("blocked",r=>t(r.oldVersion,r)),p(n).then(()=>{})}var Un=["get","getKey","getAll","getAllKeys","count"],Vn=["put","add","delete","clear"],Se=new Map;function dt(e,t){if(!(e instanceof IDBDatabase&&!(t in e)&&typeof t=="string"))return;if(Se.get(t))return Se.get(t);let n=t.replace(/FromIndex$/,""),r=t!==n,i=Vn.includes(n);if(!(n in(r?IDBIndex:IDBObjectStore).prototype)||!(i||Un.includes(n)))return;let o=async function(s,...c){let f=this.transaction(s,i?"readwrite":"readonly"),a=f.store;return r&&(a=a.index(c.shift())),(await Promise.all([a[n](...c),i&&f.done]))[0]};return Se.set(t,o),o}ft(e=>({...e,get:(t,n,r)=>dt(t,n)||e.get(t,n,r),has:(t,n)=>!!dt(t,n)||e.has(t,n)}));var Ae=class{constructor(t){this.container=t}getPlatformInfoString(){return this.container.getProviders().map(n=>{if(Wn(n)){let r=n.getImmediate();return`${r.library}/${r.version}`}else return null}).filter(n=>n).join(" ")}};function Wn(e){return e.getComponent()?.type==="VERSION"}var Te="@firebase/app",ut="0.16.5";var _=new Z("@firebase/app"),zn="@firebase/app-compat",Kn="@firebase/analytics-compat",qn="@firebase/analytics",Gn="@firebase/app-check-compat",Jn="@firebase/app-check",Yn="@firebase/auth",Qn="@firebase/auth-compat",Xn="@firebase/crashlytics",Zn="@firebase/database",er="@firebase/data-connect",tr="@firebase/database-compat",nr="@firebase/functions",rr="@firebase/functions-compat",ir="@firebase/installations",or="@firebase/installations-compat",sr="@firebase/messaging",ar="@firebase/messaging-compat",cr="@firebase/performance",fr="@firebase/performance-compat",dr="@firebase/remote-config",ur="@firebase/remote-config-compat",lr="@firebase/storage",hr="@firebase/storage-compat",pr="@firebase/firestore",gr="@firebase/ai",br="@firebase/firestore-compat",mr="firebase";var Ce="[DEFAULT]",wr={[Te]:"fire-core",[zn]:"fire-core-compat",[qn]:"fire-analytics",[Kn]:"fire-analytics-compat",[Jn]:"fire-app-check",[Gn]:"fire-app-check-compat",[Yn]:"fire-auth",[Qn]:"fire-auth-compat",[Xn]:"fire-cls",[Zn]:"fire-rtdb",[er]:"fire-data-connect",[tr]:"fire-rtdb-compat",[nr]:"fire-fn",[rr]:"fire-fn-compat",[ir]:"fire-iid",[or]:"fire-iid-compat",[sr]:"fire-fcm",[ar]:"fire-fcm-compat",[cr]:"fire-perf",[fr]:"fire-perf-compat",[dr]:"fire-rc",[ur]:"fire-rc-compat",[lr]:"fire-gcs",[hr]:"fire-gcs-compat",[pr]:"fire-fst",[br]:"fire-fst-compat",[gr]:"fire-vertex","fire-js":"fire-js",[mr]:"fire-js-all"};var te=new Map,yr=new Map,De=new Map;function lt(e,t){try{e.container.addComponent(t)}catch(n){_.debug(`Component ${t.name} failed to register with FirebaseApp ${e.name}`,n)}}function I(e){let t=e.name;if(De.has(t))return _.debug(`There were multiple attempts to register component ${t}.`),!1;De.set(t,e);for(let n of te.values())lt(n,e);for(let n of yr.values())lt(n,e);return!0}function U(e,t){let n=e.container.getProvider("heartbeat").getImmediate({optional:!0});return n&&n.triggerHeartbeat(),e.container.getProvider(t)}var Er={"no-app":"No Firebase App '{$appName}' has been created - call initializeApp() first","bad-app-name":"Illegal App name: '{$appName}'","duplicate-app":"Firebase App named '{$appName}' already exists with different {$mismatchedParam}. Existing: '{$oldValue}'. New: '{$newValue}'.","app-deleted":"Firebase App named '{$appName}' already deleted","server-app-deleted":"Firebase Server App has been deleted","no-options":"Need to provide options, when not being deployed to hosting via source.","invalid-app-argument":"firebase.{$appName}() takes either no argument or a Firebase App instance.","invalid-log-argument":"First argument to `onLog` must be null or a function.","idb-open":"Error thrown when opening IndexedDB. Original error: {$originalErrorMessage}.","idb-get":"Error thrown when reading from IndexedDB. Original error: {$originalErrorMessage}.","idb-set":"Error thrown when writing to IndexedDB. Original error: {$originalErrorMessage}.","idb-delete":"Error thrown when deleting from IndexedDB. Original error: {$originalErrorMessage}.","finalization-registry-not-supported":"FirebaseServerApp deleteOnDeref field defined but the JS runtime does not support FinalizationRegistry.","invalid-server-app-environment":"FirebaseServerApp is not for use in browser environments."},E=new y("app","Firebase",Er);var ke=class{constructor(t,n,r){this._isDeleted=!1,this._options={...t},this._config={...n},this._name=n.name,this._automaticDataCollectionEnabled=n.automaticDataCollectionEnabled,this._container=r,this.container.addComponent(new h("app",()=>this,"PUBLIC"))}get automaticDataCollectionEnabled(){return this.checkDestroyed(),this._automaticDataCollectionEnabled}set automaticDataCollectionEnabled(t){this.checkDestroyed(),this._automaticDataCollectionEnabled=t}get name(){return this.checkDestroyed(),this._name}get options(){return this.checkDestroyed(),this._options}get config(){return this.checkDestroyed(),this._config}get container(){return this._container}get isDeleted(){return this._isDeleted}set isDeleted(t){this._isDeleted=t}checkDestroyed(){if(this.isDeleted)throw E.create("app-deleted",{appName:this._name})}};function Ne(e,t={}){let n=e;typeof t!="object"&&(t={name:t});let r={name:Ce,automaticDataCollectionEnabled:!0,...t},i=r.name;if(typeof i!="string"||!i)throw E.create("bad-app-name",{appName:String(i)});if(n||(n=be()),!n)throw E.create("no-options");let o=te.get(i);if(o)if(Q(n,o.options)){if(Q(r,o.config))return o;throw E.create("duplicate-app",{appName:i,mismatchedParam:"config",oldValue:JSON.stringify(o.config),newValue:JSON.stringify(r)})}else throw E.create("duplicate-app",{appName:i,mismatchedParam:"options",oldValue:JSON.stringify(o.options),newValue:JSON.stringify(n)});let s=new X(i);for(let f of De.values())s.addComponent(f);let c=new ke(n,r,s);return te.set(i,c),c}function xe(e=Ce){let t=te.get(e);if(!t&&e===Ce&&be())return Ne();if(!t)throw E.create("no-app",{appName:e});return t}function g(e,t,n){let r=wr[e]??e;n&&(r+=`-${n}`);let i=r.match(/\s|\//),o=t.match(/\s|\//);if(i||o){let s=[`Unable to register library "${r}" with version "${t}":`];i&&s.push(`library name "${r}" contains illegal characters (whitespace or "/")`),i&&o&&s.push("and"),o&&s.push(`version name "${t}" contains illegal characters (whitespace or "/")`),_.warn(s.join(" "));return}I(new h(`${r}-version`,()=>({library:r,version:t}),"VERSION"))}var _r="firebase-heartbeat-database",Ir=1,j="firebase-heartbeat-store",ve=null;function bt(){return ve||(ve=T(_r,Ir,{upgrade:(e,t)=>{switch(t){case 0:try{e.createObjectStore(j)}catch(n){console.warn(n)}}}}).catch(e=>{throw E.create("idb-open",{originalErrorMessage:e.message})})),ve}async function Sr(e){try{let n=(await bt()).transaction(j),r=await n.objectStore(j).get(mt(e));return await n.done,r}catch(t){if(t instanceof w)_.warn(t.message);else{let n=E.create("idb-get",{originalErrorMessage:t?.message});_.warn(n.message)}}}async function ht(e,t){try{let r=(await bt()).transaction(j,"readwrite");await r.objectStore(j).put(t,mt(e)),await r.done}catch(n){if(n instanceof w)_.warn(n.message);else{let r=E.create("idb-set",{originalErrorMessage:n?.message});_.warn(r.message)}}}function mt(e){return`${e.name}!${e.options.appId}`}var vr=1024,Ar=30,Oe=class{constructor(t){this.container=t,this._heartbeatsCache=null;let n=this.container.getProvider("app").getImmediate();this._storage=new Re(n),this._heartbeatsCachePromise=this._storage.read().then(r=>(this._heartbeatsCache=r,r))}async triggerHeartbeat(){try{let n=this.container.getProvider("platform-logger").getImmediate().getPlatformInfoString(),r=pt();if(this._heartbeatsCache?.heartbeats==null&&(this._heartbeatsCache=await this._heartbeatsCachePromise,this._heartbeatsCache?.heartbeats==null)||this._heartbeatsCache.lastSentHeartbeatDate===r||this._heartbeatsCache.heartbeats.some(i=>i.date===r))return;if(this._heartbeatsCache.heartbeats.push({date:r,agent:n}),this._heartbeatsCache.heartbeats.length>Ar){let i=Cr(this._heartbeatsCache.heartbeats);this._heartbeatsCache.heartbeats.splice(i,1)}return this._storage.overwrite(this._heartbeatsCache)}catch(t){_.warn(t)}}async getHeartbeatsHeader(){try{if(this._heartbeatsCache===null&&await this._heartbeatsCachePromise,this._heartbeatsCache?.heartbeats==null||this._heartbeatsCache.heartbeats.length===0)return"";let t=pt(),{heartbeatsToSend:n,unsentEntries:r}=Tr(this._heartbeatsCache.heartbeats),i=ge(JSON.stringify({version:2,heartbeats:n}));return this._heartbeatsCache.lastSentHeartbeatDate=t,r.length>0?(this._heartbeatsCache.heartbeats=r,await this._storage.overwrite(this._heartbeatsCache)):(this._heartbeatsCache.heartbeats=[],this._storage.overwrite(this._heartbeatsCache)),i}catch(t){return _.warn(t),""}}};function pt(){return new Date().toISOString().substring(0,10)}function Tr(e,t=vr){let n=[],r=e.slice();for(let i of e){let o=n.find(s=>s.agent===i.agent);if(o){if(o.dates.push(i.date),gt(n)>t){o.dates.pop();break}}else if(n.push({agent:i.agent,dates:[i.date]}),gt(n)>t){n.pop();break}r=r.slice(1)}return{heartbeatsToSend:n,unsentEntries:r}}var Re=class{constructor(t){this.app=t,this._canUseIndexedDBPromise=this.runIndexedDBEnvironmentCheck()}async runIndexedDBEnvironmentCheck(){return J()?Y().then(()=>!0).catch(()=>!1):!1}async read(){if(await this._canUseIndexedDBPromise){let n=await Sr(this.app);return n?.heartbeats?n:{heartbeats:[]}}else return{heartbeats:[]}}async overwrite(t){if(await this._canUseIndexedDBPromise){let r=await this.read();return ht(this.app,{lastSentHeartbeatDate:t.lastSentHeartbeatDate??r.lastSentHeartbeatDate,heartbeats:t.heartbeats})}else return}async add(t){if(await this._canUseIndexedDBPromise){let r=await this.read();return ht(this.app,{lastSentHeartbeatDate:t.lastSentHeartbeatDate??r.lastSentHeartbeatDate,heartbeats:[...r.heartbeats,...t.heartbeats]})}else return}};function gt(e){return ge(JSON.stringify({version:2,heartbeats:e})).length}function Cr(e){if(e.length===0)return-1;let t=0,n=e[0].date;for(let r=1;r<e.length;r++)e[r].date<n&&(n=e[r].date,t=r);return t}function Dr(e){I(new h("platform-logger",t=>new Ae(t),"PRIVATE")),I(new h("heartbeat",t=>new Oe(t),"PRIVATE")),g(Te,ut,e),g(Te,ut,"esm2020"),g("fire-js","")}Dr("");var kr="firebase",Or="13.2.0";g(kr,Or,"app");var Et="@firebase/installations",Fe="0.6.24";var _t=1e4,It=`w:${Fe}`,St="FIS_v2",Rr="https://firebaseinstallations.googleapis.com/v1",Nr=3600*1e3,xr="installations",Mr="Installations";var Br={"missing-app-config-values":'Missing App configuration value: "{$valueName}"',"not-registered":"Firebase Installation is not registered.","installation-not-found":"Firebase Installation not found.","request-failed":'{$requestName} request failed with error "{$serverCode} {$serverStatus}: {$serverMessage}"',"app-offline":"Could not process request. Application offline.","delete-pending-registration":"Can't delete installation while there is a pending registration request."},D=new y(xr,Mr,Br);function vt(e){return e instanceof w&&e.code.includes("request-failed")}function At({projectId:e}){return`${Rr}/projects/${e}/installations`}function Tt(e){return{token:e.token,requestStatus:2,expiresIn:Fr(e.expiresIn),creationTime:Date.now()}}async function Ct(e,t){let r=(await t.json()).error;return D.create("request-failed",{requestName:e,serverCode:r.code,serverMessage:r.message,serverStatus:r.status})}function Dt({apiKey:e}){return new Headers({"Content-Type":"application/json",Accept:"application/json","x-goog-api-key":e})}function Pr(e,{refreshToken:t}){let n=Dt(e);return n.append("Authorization",Lr(t)),n}async function kt(e){let t=await e();return t.status>=500&&t.status<600?e():t}function Fr(e){return Number(e.replace("s","000"))}function Lr(e){return`${St} ${e}`}async function $r({appConfig:e,heartbeatServiceProvider:t},{fid:n}){let r=At(e),i=Dt(e),o=t.getImmediate({optional:!0});if(o){let a=await o.getHeartbeatsHeader();a&&i.append("x-firebase-client",a)}let s={fid:n,authVersion:St,appId:e.appId,sdkVersion:It},c={method:"POST",headers:i,body:JSON.stringify(s)},f=await kt(()=>fetch(r,c));if(f.ok){let a=await f.json();return{fid:a.fid||n,registrationStatus:2,refreshToken:a.refreshToken,authToken:Tt(a.authToken)}}else throw await Ct("Create Installation",f)}function Ot(e){return new Promise(t=>{setTimeout(t,e)})}function Hr(e){return btoa(String.fromCharCode(...e)).replace(/\+/g,"-").replace(/\//g,"_")}var jr=/^[cdef][\w-]{21}$/,Pe="";function Ur(){try{let e=new Uint8Array(17);(self.crypto||self.msCrypto).getRandomValues(e),e[0]=112+e[0]%16;let n=Vr(e);return jr.test(n)?n:Pe}catch{return Pe}}function Vr(e){return Hr(e).substr(0,22)}function x(e){return`${e.appName}!${e.appId}`}var N=new Map;function Rt(e,t){let n=x(e);Nt(n,t),Kr(n,t)}function Wr(e,t){xt();let n=x(e),r=N.get(n);r||(r=new Set,N.set(n,r)),r.add(t)}function zr(e,t){let n=x(e),r=N.get(n);r&&(r.delete(t),r.size===0&&N.delete(n),Mt())}function Nt(e,t){let n=N.get(e);if(n)for(let r of n)r(t)}function Kr(e,t){let n=xt();n&&n.postMessage({key:e,fid:t}),Mt()}var C=null;function xt(){return!C&&"BroadcastChannel"in self&&(C=new BroadcastChannel("[Firebase] FID Change"),C.onmessage=e=>{Nt(e.data.key,e.data.fid)}),C}function Mt(){N.size===0&&C&&(C.close(),C=null)}var qr="firebase-installations-database",Gr=1,k="firebase-installations-store",Me=null;function Le(){return Me||(Me=T(qr,Gr,{upgrade:(e,t)=>{switch(t){case 0:e.createObjectStore(k)}}})),Me}async function ne(e,t){let n=x(e),i=(await Le()).transaction(k,"readwrite"),o=i.objectStore(k),s=await o.get(n);return await o.put(t,n),await i.done,(!s||s.fid!==t.fid)&&Rt(e,t.fid),t}async function Bt(e){let t=x(e),r=(await Le()).transaction(k,"readwrite");await r.objectStore(k).delete(t),await r.done}async function re(e,t){let n=x(e),i=(await Le()).transaction(k,"readwrite"),o=i.objectStore(k),s=await o.get(n),c=t(s);return c===void 0?await o.delete(n):await o.put(c,n),await i.done,c&&(!s||s.fid!==c.fid)&&Rt(e,c.fid),c}async function $e(e){let t,n=await re(e.appConfig,r=>{let i=Jr(r),o=Yr(e,i);return t=o.registrationPromise,o.installationEntry});return n.fid===Pe?{installationEntry:await t}:{installationEntry:n,registrationPromise:t}}function Jr(e){let t=e||{fid:Ur(),registrationStatus:0};return Pt(t)}function Yr(e,t){if(t.registrationStatus===0){if(!navigator.onLine){let i=Promise.reject(D.create("app-offline"));return{installationEntry:t,registrationPromise:i}}let n={fid:t.fid,registrationStatus:1,registrationTime:Date.now()},r=Qr(e,n);return{installationEntry:n,registrationPromise:r}}else return t.registrationStatus===1?{installationEntry:t,registrationPromise:Xr(e)}:{installationEntry:t}}async function Qr(e,t){try{let n=await $r(e,t);return ne(e.appConfig,n)}catch(n){throw vt(n)&&n.customData.serverCode===409?await Bt(e.appConfig):await ne(e.appConfig,{fid:t.fid,registrationStatus:0}),n}}async function Xr(e){let t=await wt(e.appConfig);for(;t.registrationStatus===1;)await Ot(100),t=await wt(e.appConfig);if(t.registrationStatus===0){let{installationEntry:n,registrationPromise:r}=await $e(e);return r||n}return t}function wt(e){return re(e,t=>{if(!t)throw D.create("installation-not-found");return Pt(t)})}function Pt(e){return Zr(e)?{fid:e.fid,registrationStatus:0}:e}function Zr(e){return e.registrationStatus===1&&e.registrationTime+_t<Date.now()}async function ei({appConfig:e,heartbeatServiceProvider:t},n){let r=ti(e,n),i=Pr(e,n),o=t.getImmediate({optional:!0});if(o){let a=await o.getHeartbeatsHeader();a&&i.append("x-firebase-client",a)}let s={installation:{sdkVersion:It,appId:e.appId}},c={method:"POST",headers:i,body:JSON.stringify(s)},f=await kt(()=>fetch(r,c));if(f.ok){let a=await f.json();return Tt(a)}else throw await Ct("Generate Auth Token",f)}function ti(e,{fid:t}){return`${At(e)}/${t}/authTokens:generate`}async function He(e,t=!1){let n,r=await re(e.appConfig,o=>{if(!Ft(o))throw D.create("not-registered");let s=o.authToken;if(!t&&ii(s))return o;if(s.requestStatus===1)return n=ni(e,t),o;{if(!navigator.onLine)throw D.create("app-offline");let c=si(o);return n=ri(e,c),c}});return n?await n:r.authToken}async function ni(e,t){let n=await yt(e.appConfig);for(;n.authToken.requestStatus===1;)await Ot(100),n=await yt(e.appConfig);let r=n.authToken;return r.requestStatus===0?He(e,t):r}function yt(e){return re(e,t=>{if(!Ft(t))throw D.create("not-registered");let n=t.authToken;return ai(n)?{...t,authToken:{requestStatus:0}}:t})}async function ri(e,t){try{let n=await ei(e,t),r={...t,authToken:n};return await ne(e.appConfig,r),n}catch(n){if(vt(n)&&(n.customData.serverCode===401||n.customData.serverCode===404))await Bt(e.appConfig);else{let r={...t,authToken:{requestStatus:0}};await ne(e.appConfig,r)}throw n}}function Ft(e){return e!==void 0&&e.registrationStatus===2}function ii(e){return e.requestStatus===2&&!oi(e)}function oi(e){let t=Date.now();return t<e.creationTime||e.creationTime+e.expiresIn<t+Nr}function si(e){let t={requestStatus:1,requestTime:Date.now()};return{...e,authToken:t}}function ai(e){return e.requestStatus===1&&e.requestTime+_t<Date.now()}async function ci(e){let t=e,{installationEntry:n,registrationPromise:r}=await $e(t);return r?r.catch(console.error):He(t).catch(console.error),n.fid}async function fi(e,t=!1){let n=e;return await di(n),(await He(n,t)).token}async function di(e){let{registrationPromise:t}=await $e(e);t&&await t}function Lt(e,t){let{appConfig:n}=e;return Wr(n,t),()=>{zr(n,t)}}function ui(e){if(!e||!e.options)throw Be("App Configuration");if(!e.name)throw Be("App Name");let t=["projectId","apiKey","appId"];for(let n of t)if(!e.options[n])throw Be(n);return{appName:e.name,projectId:e.options.projectId,apiKey:e.options.apiKey,appId:e.options.appId}}function Be(e){return D.create("missing-app-config-values",{valueName:e})}var $t="installations",li="installations-internal",hi=e=>{let t=e.getProvider("app").getImmediate(),n=ui(t),r=U(t,"heartbeat");return{app:t,appConfig:n,heartbeatServiceProvider:r,_delete:()=>Promise.resolve()}},pi=e=>{let t=e.getProvider("app").getImmediate(),n=U(t,$t).getImmediate();return{getId:()=>ci(n),getToken:i=>fi(n,i)}};function gi(){I(new h($t,hi,"PUBLIC")),I(new h(li,pi,"PRIVATE"))}gi();g(Et,Fe);g(Et,Fe,"esm2020");var bi="/firebase-messaging-sw.js",mi="/firebase-cloud-messaging-push-scope",Xt="BDOU99-h67HcA6JeFXHbSNMu7e2yNNu3RzoMj8TM4W88jITfq7ZmPvIM1Iv-4_l2LxQcYwhqby2xGpWwzjfAnG4",wi="https://fcmregistrations.googleapis.com/v1",Zt="google.c.a.c_id",yi="google.c.a.c_l",Ei="google.c.a.ts",_i="google.c.a.e",Ht=1e4,jt;(function(e){e[e.DATA_MESSAGE=1]="DATA_MESSAGE",e[e.DISPLAY_NOTIFICATION=3]="DISPLAY_NOTIFICATION"})(jt||(jt={}));var M;(function(e){e.PUSH_RECEIVED="push-received",e.NOTIFICATION_CLICKED="notification-clicked",e.FID_REGISTERED="fid-registered"})(M||(M={}));function b(e){let t=new Uint8Array(e);return btoa(String.fromCharCode(...t)).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_")}function en(e){let t="=".repeat((4-e.length%4)%4),n=(e+t).replace(/\-/g,"+").replace(/_/g,"/"),r=atob(n),i=new Uint8Array(r.length);for(let o=0;o<r.length;++o)i[o]=r.charCodeAt(o);return i}var je="fcm_token_details_db",Ii=5,Ut="fcm_token_object_Store";async function Si(e){if("databases"in indexedDB&&!(await indexedDB.databases()).map(o=>o.name).includes(je))return null;let t=null;return(await T(je,Ii,{upgrade:async(r,i,o,s)=>{if(i<2||!r.objectStoreNames.contains(Ut))return;let c=s.objectStore(Ut),f=await c.index("fcmSenderId").get(e);if(await c.clear(),!!f){if(i===2){let a=f;if(!a.auth||!a.p256dh||!a.endpoint)return;t={token:a.fcmToken,createTime:a.createTime??Date.now(),subscriptionOptions:{auth:a.auth,p256dh:a.p256dh,endpoint:a.endpoint,swScope:a.swScope,vapidKey:typeof a.vapidKey=="string"?a.vapidKey:b(a.vapidKey)}}}else if(i===3){let a=f;t={token:a.fcmToken,createTime:a.createTime,subscriptionOptions:{auth:b(a.auth),p256dh:b(a.p256dh),endpoint:a.endpoint,swScope:a.swScope,vapidKey:b(a.vapidKey)}}}else if(i===4){let a=f;t={token:a.fcmToken,createTime:a.createTime,subscriptionOptions:{auth:b(a.auth),p256dh:b(a.p256dh),endpoint:a.endpoint,swScope:a.swScope,vapidKey:b(a.vapidKey)}}}}}})).close(),await H(je),await H("fcm_vapid_details_db"),await H("undefined"),vi(t)?t:null}function vi(e){if(!e||!e.subscriptionOptions)return!1;let{subscriptionOptions:t}=e;return typeof e.createTime=="number"&&e.createTime>0&&typeof e.token=="string"&&e.token.length>0&&typeof t.auth=="string"&&t.auth.length>0&&typeof t.p256dh=="string"&&t.p256dh.length>0&&typeof t.endpoint=="string"&&t.endpoint.length>0&&typeof t.swScope=="string"&&t.swScope.length>0&&typeof t.vapidKey=="string"&&t.vapidKey.length>0}var Ai={"missing-app-config-values":'Missing App configuration value: "{$valueName}"',"only-available-in-window":"This method is available in a Window context.","only-available-in-sw":"This method is available in a service worker context.","permission-default":"The notification permission was not granted and dismissed instead.","permission-blocked":"The notification permission was not granted and blocked instead.","unsupported-browser":"This browser doesn't support the API's required to use the Firebase SDK.","indexed-db-unsupported":"This browser doesn't support indexedDb.open() (ex. Safari iFrame, Firefox Private Browsing, etc)","failed-service-worker-registration":"We are unable to register the default service worker. {$browserErrorMessage}","token-subscribe-failed":"A problem occurred while subscribing the user to FCM: {$errorInfo}","token-subscribe-no-token":"FCM returned no token when subscribing the user to push.","fid-registration-failed":"A problem occurred while creating an FCM registration via FID: {$errorInfo}","fid-unregister-failed":"A problem occurred while unregistering the FCM registration via FID: {$errorInfo}","fid-registration-idb-schema-unavailable":"Unable to read or persist FID registration metadata because the messaging IndexedDB schema is unavailable (for example, the database could not be upgraded to the latest version).","token-unsubscribe-failed":"A problem occurred while unsubscribing the user from FCM: {$errorInfo}","token-update-failed":"A problem occurred while updating the user from FCM: {$errorInfo}","token-update-no-token":"FCM returned no token when updating the user to push.","use-sw-after-get-token":"The useServiceWorker() method may only be called once and must be called before calling getToken() to ensure your service worker is used.","invalid-sw-registration":"The input to useServiceWorker() must be a ServiceWorkerRegistration.","invalid-bg-handler":"The input to setBackgroundMessageHandler() must be a function.","invalid-vapid-key":"The public VAPID key must be a string.","use-vapid-key-after-get-token":"The usePublicVapidKey() method may only be called once and must be called before calling getToken() to ensure your VAPID key is used.","invalid-on-registered-handler":"No onRegistered callback handler was provided or registered. Implement onRegistered() before register()."},d=new y("messaging","Messaging",Ai);var Vt="firebase-messaging-database",Wt=2,O="firebase-messaging-store",S="firebase-messaging-fid-registration-store",Ti={openDB:T,deleteDB:H},zt=Ti,V=null;function Ci(e,t,n){switch(t){case 0:if(e.createObjectStore(O),n===1)break;case 1:n===2&&e.createObjectStore(S)}}function Kt(e){return{upgrade:(t,n)=>{Ci(t,n,e)},blocked:()=>{},blocking:(t,n,r)=>{V=null,r.target?.close()},terminated:()=>{V=null}}}function ie(){return V||(V=zt.openDB(Vt,Wt,Kt(2)).catch(()=>zt.openDB(Vt,Wt-1,Kt(1)))),V}function tn(e,t){return e.objectStoreNames.contains(t)}function nn(e){if(!tn(e,S))throw d.create("fid-registration-idb-schema-unavailable")}async function Di(e){let t=oe(e),r=await(await ie()).transaction(O).objectStore(O).get(t);if(r)return r;{let i=await Si(e.appConfig.senderId);if(i)return await ze(e,i),i}}async function ze(e,t){let n=oe(e),r=await ie(),i=[O],o=tn(r,S);o&&i.push(S);let s=r.transaction(i,"readwrite");return await s.objectStore(O).put(t,n),o&&await s.objectStore(S).delete(n),await s.done,t}async function rn(e){let t=oe(e),n=await ie();return nn(n),await n.transaction(S).objectStore(S).get(t)}async function ki(e,t){let n=oe(e),r=await ie();nn(r);let i=r.transaction([O,S],"readwrite");return await i.objectStore(S).put(t,n),await i.objectStore(O).delete(n),await i.done,t}function oe({appConfig:e}){return e.appId}var qt="@firebase/messaging",Ve="0.13.3";var Oi=3,Ri=1e3;async function Ni(e,t){let n=await ae(e),r=Ke(t,e.appConfig.appName,!1),i={method:"POST",headers:n,body:JSON.stringify(r)},o;try{o=await(await fetch(se(e.appConfig),i)).json()}catch(s){throw d.create("token-subscribe-failed",{errorInfo:s?.toString()})}if(o.error){let s=o.error.message;throw d.create("token-subscribe-failed",{errorInfo:s})}if(!o.token)throw d.create("token-subscribe-no-token");return o.token}async function xi(e,t){let n=await ae(e),r=Ke(t,e.appConfig.appName,!0),i={method:"POST",headers:n,body:JSON.stringify(r)},o;try{o=await Li(()=>fetch(se(e.appConfig),i),Oi,Ri)}catch(f){throw d.create("fid-registration-failed",{errorInfo:f?.toString()})}if(o.ok)return{responseFid:await Mi(o)};let s;try{s=await o.json()}catch{throw d.create("fid-registration-failed",{errorInfo:o.statusText})}let c=s.error?.message??o.statusText;throw d.create("fid-registration-failed",{errorInfo:c})}async function Mi(e){let t=await e.text();if(!t.trim())throw d.create("fid-registration-failed",{errorInfo:"CreateRegistration succeeded but response body is empty"});let n;try{n=JSON.parse(t)}catch{throw d.create("fid-registration-failed",{errorInfo:"CreateRegistration succeeded but response body is not valid JSON"})}let r=n.name;if(typeof r!="string"||r.length===0)throw d.create("fid-registration-failed",{errorInfo:"CreateRegistration succeeded but response did not include a non-empty name"});return Bi(r)}var Gt="/registrations/";function Bi(e){let t=e.indexOf(Gt);if(t!==-1){let n=e.slice(t+Gt.length);if(n.length>0)return n}throw d.create("fid-registration-failed",{errorInfo:"CreateRegistration succeeded but response name is not a valid registration resource name"})}async function Pi(e,t){let n=await ae(e),r=Ke(t.subscriptionOptions,e.appConfig.appName,!1),i={method:"PATCH",headers:n,body:JSON.stringify(r)},o;try{o=await(await fetch(`${se(e.appConfig)}/${t.token}`,i)).json()}catch(s){throw d.create("token-update-failed",{errorInfo:s?.toString()})}if(o.error){let s=o.error.message;throw d.create("token-update-failed",{errorInfo:s})}if(!o.token)throw d.create("token-update-no-token");return o.token}async function Fi(e,t){let r={method:"DELETE",headers:await ae(e)};try{let o=await(await fetch(`${se(e.appConfig)}/${t}`,r)).json();if(o.error){let s=o.error.message;throw d.create("token-unsubscribe-failed",{errorInfo:s})}}catch(i){throw d.create("token-unsubscribe-failed",{errorInfo:i?.toString()})}}async function Li(e,t,n){let r;for(let i=0;i<t;i++)try{return await e()}catch(o){if(r=o,i<t-1){let s=n*Math.pow(2,i);await new Promise(c=>setTimeout(c,s))}}throw r}function se({projectId:e}){return`${wi}/projects/${e}/registrations`}async function ae({appConfig:e,installations:t}){let n=await t.getToken();return new Headers({"Content-Type":"application/json",Accept:"application/json","x-goog-api-key":e.apiKey,"x-goog-firebase-installations-auth":`FIS ${n}`})}function $i(e,t){try{if(/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(e))return new URL(e).host}catch{}try{if(typeof self<"u"&&self.location?.href)return new URL(e,self.location.origin).host}catch{}return typeof self<"u"&&self.location?.host?self.location.host:t}function Ke({p256dh:e,auth:t,endpoint:n,vapidKey:r,swScope:i},o,s){let c={web:{origin:$i(i,o),endpoint:n,auth:t,p256dh:e}};return s&&(c.fcm_sdk_version=Ve),r!==Xt&&(c.web.applicationPubKey=r),c}var Hi=10080*60*1e3;async function ji(e){let t=await Vi(e.swRegistration,e.vapidKey),n={vapidKey:e.vapidKey,swScope:e.swRegistration.scope,endpoint:t.endpoint,auth:b(t.getKey("auth")),p256dh:b(t.getKey("p256dh"))},r=await Di(e.firebaseDependencies);if(r){if(Wi(r.subscriptionOptions,n))return Date.now()>=r.createTime+Hi?Ui(e,{token:r.token,createTime:Date.now(),subscriptionOptions:n}):r.token;try{await Fi(e.firebaseDependencies,r.token)}catch(i){console.warn(i)}return Jt(e.firebaseDependencies,n)}else return Jt(e.firebaseDependencies,n)}async function Ui(e,t){try{let n=await Pi(e.firebaseDependencies,t),r={...t,token:n,createTime:Date.now()};return await ze(e.firebaseDependencies,r),n}catch(n){throw n}}async function Jt(e,t){let r={token:await Ni(e,t),createTime:Date.now(),subscriptionOptions:t};return await ze(e,r),r.token}async function Vi(e,t){let n=await e.pushManager.getSubscription();return n||e.pushManager.subscribe({userVisibleOnly:!0,applicationServerKey:en(t)})}function Wi(e,t){let n=t.vapidKey===e.vapidKey,r=t.endpoint===e.endpoint,i=t.auth===e.auth,o=t.p256dh===e.p256dh;return n&&r&&i&&o}function zi(e,t){let n=e.onRegisteredHandler;n&&(typeof n=="function"?n(t):n.next(t))}async function Ki(e){try{e.swRegistration=await navigator.serviceWorker.register(bi,{scope:mi}),e.swRegistration.update().catch(()=>{}),await qi(e.swRegistration)}catch(t){throw d.create("failed-service-worker-registration",{browserErrorMessage:t?.message})}}async function qi(e){return new Promise((t,n)=>{let r=setTimeout(()=>n(new Error(`Service worker not registered after ${Ht} ms`)),Ht),i=e.installing||e.waiting;e.active?(clearTimeout(r),t()):i?i.onstatechange=o=>{o.target?.state==="activated"&&(i.onstatechange=null,clearTimeout(r),t())}:(clearTimeout(r),n(new Error("No incoming service worker found.")))})}async function on(e,t){if(!t&&!e.swRegistration&&await Ki(e),!(!t&&e.swRegistration)){if(!(t instanceof ServiceWorkerRegistration))throw d.create("invalid-sw-registration");e.swRegistration=t}}async function sn(e,t){t?e.vapidKey=t:e.vapidKey||(e.vapidKey=Xt)}var Yt=3;async function Gi(e,t){let n=await Ji(e.swRegistration,e.vapidKey),r={vapidKey:e.vapidKey,swScope:e.swRegistration.scope,endpoint:n.endpoint,auth:b(n.getKey("auth")),p256dh:b(n.getKey("p256dh"))},i=e.firebaseDependencies.installations;for(let o=0;o<Yt;o++){let{responseFid:s}=await xi(e.firebaseDependencies,r);if(s===t)return;o<Yt-1&&await i.getToken(!0)}throw d.create("fid-registration-failed",{errorInfo:"CreateRegistration response FID does not match Firebase Installation ID"})}async function Ji(e,t){let n=await e.pushManager.getSubscription();return n||e.pushManager.subscribe({userVisibleOnly:!0,applicationServerKey:en(t)})}var Yi=10080*60*1e3;async function an(e,t){if(!navigator)throw d.create("only-available-in-window");if(Notification.permission==="default"&&await Notification.requestPermission(),Notification.permission!=="granted")throw d.create("permission-blocked");if(!e.onRegisteredHandler)throw d.create("invalid-on-registered-handler");await sn(e,t?.vapidKey),await on(e,t?.serviceWorkerRegistration);let n=e._registerNotifyChain.catch(()=>{});return e._registerNotifyChain=n.then(async()=>{let r=await e.firebaseDependencies.installations.getId(),i=await rn(e.firebaseDependencies),o=Date.now();if((!i||i.fid!==r||o>=i.lastRegisterTime+Yi)&&(await Gi(e,r),await ki(e.firebaseDependencies,{fid:r,lastRegisterTime:o,vapidKey:e.vapidKey})),!e.onRegisteredHandler)throw d.create("invalid-on-registered-handler");zi(e,r)}),e._registerNotifyChain}function Qi(e,t){return Lt(t,()=>{(async()=>!e.onRegisteredHandler||!await rn(e.firebaseDependencies)||await an(e).catch(()=>{}))()})}function Qt(e){let t={from:e.from,collapseKey:e.collapse_key,messageId:e.fcmMessageId};return Xi(t,e),Zi(t,e),eo(t,e),t}function Xi(e,t){if(!t.notification)return;e.notification={};let n=t.notification.title;n&&(e.notification.title=n);let r=t.notification.body;r&&(e.notification.body=r);let i=t.notification.image;i&&(e.notification.image=i);let o=t.notification.icon;o&&(e.notification.icon=o)}function Zi(e,t){t.data&&(e.data=t.data)}function eo(e,t){if(!t.fcmOptions&&!t.notification?.click_action)return;e.fcmOptions={};let n=t.fcmOptions?.link??t.notification?.click_action;n&&(e.fcmOptions.link=n);let r=t.fcmOptions?.analytics_label;r&&(e.fcmOptions.analyticsLabel=r)}function to(e){return typeof e=="object"&&!!e&&Zt in e}function no(e){if(!e||!e.options)throw Ue("App Configuration Object");if(!e.name)throw Ue("App Name");let t=["projectId","apiKey","appId","messagingSenderId"],{options:n}=e;for(let r of t)if(!n[r])throw Ue(r);return{appName:e.name,projectId:n.projectId,apiKey:n.apiKey,appId:n.appId,senderId:n.messagingSenderId}}function Ue(e){return d.create("missing-app-config-values",{valueName:e})}var We=class{constructor(t,n,r){this.deliveryMetricsExportedToBigQueryEnabled=!1,this.onBackgroundMessageHandler=null,this.onMessageHandler=null,this.onRegisteredHandler=null,this.onUnregisteredHandler=null,this._registerNotifyChain=Promise.resolve(),this._fidChangeUnsubscribe=null,this.logEvents=[],this.logQueue={state:"stopped"};let i=no(t);this.firebaseDependencies={app:t,appConfig:i,installations:n,analyticsProvider:r}}_delete(){return this._fidChangeUnsubscribe&&(this._fidChangeUnsubscribe(),this._fidChangeUnsubscribe=null),this.logQueue.state==="scheduled"&&clearTimeout(this.logQueue.timerId),this.logQueue={state:"stopped"},Promise.resolve()}};async function cn(e,t){if(!navigator)throw d.create("only-available-in-window");if(Notification.permission==="default"&&await Notification.requestPermission(),Notification.permission!=="granted")throw d.create("permission-blocked");return await sn(e,t?.vapidKey),await on(e,t?.serviceWorkerRegistration),ji(e)}async function ro(e,t,n){let r=io(t);(await e.firebaseDependencies.analyticsProvider.get()).logEvent(r,{message_id:n[Zt],message_name:n[yi],message_time:n[Ei],message_device_time:Math.floor(Date.now()/1e3)})}function io(e){switch(e){case M.NOTIFICATION_CLICKED:return"notification_open";case M.PUSH_RECEIVED:return"notification_foreground";default:throw new Error}}async function oo(e,t){let n=t.data;if(!n.isFirebaseMessaging)return;if(e.onMessageHandler&&n.messageType===M.PUSH_RECEIVED&&(typeof e.onMessageHandler=="function"?e.onMessageHandler(Qt(n)):e.onMessageHandler.next(Qt(n))),e.onRegisteredHandler&&n.messageType===M.FID_REGISTERED){let i=n.fid;typeof e.onRegisteredHandler=="function"?e.onRegisteredHandler(i):e.onRegisteredHandler.next(i)}let r=n.data;to(r)&&r[_i]==="1"&&await ro(e,n.messageType,r)}var so=e=>{let t=new We(e.getProvider("app").getImmediate(),e.getProvider("installations-internal").getImmediate(),e.getProvider("analytics-internal"));return navigator.serviceWorker.addEventListener("message",n=>oo(t,n)),t._fidChangeUnsubscribe=Qi(t,e.getProvider("installations").getImmediate()),t},ao=e=>{let t=e.getProvider("messaging").getImmediate();return{getToken:r=>cn(t,r),register:r=>an(t,r)}};function co(){I(new h("messaging",so,"PUBLIC")),I(new h("messaging-internal",ao,"PRIVATE")),g(qt,Ve),g(qt,Ve,"esm2020")}async function qe(){try{await Y()}catch{return!1}return typeof window<"u"&&J()&&it()&&"serviceWorker"in navigator&&"PushManager"in window&&"Notification"in window&&"fetch"in window&&ServiceWorkerRegistration.prototype.hasOwnProperty("showNotification")&&PushSubscription.prototype.hasOwnProperty("getKey")}function Ge(e=xe()){return qe().then(t=>{if(!t)throw d.create("unsupported-browser")},t=>{throw d.create("indexed-db-unsupported")}),U(me(e),"messaging").getImmediate()}async function Je(e,t){return e=me(e),cn(e,t)}co();var fo={apiKey:"AIzaSyAtGw80K0r_bJHM9tCohE2EKBO5g3TbIv8",projectId:"abyan-cd475",messagingSenderId:"979192443264",appId:"1:979192443264:web:2b71a47e7cdad5ef755165"},ln="BPqZj_GOZL-VttdZG_lqNGFQINWUfbYaWeMdR5YmE3qqO7BfjA0nwjEjAVKQ6SjCowi4NnvjWL9bDs7qLrQRySc",hn=Ne(fo,"abyan-push"),l=e=>document.getElementById(e),W=document.querySelector("form"),pn={public:{title:"\u0625\u0634\u0639\u0627\u0631\u0627\u062A \u0623\u062E\u0628\u0627\u0631 \u0623\u0628\u064A\u0646 \u0648\u0625\u0639\u0644\u0627\u0646\u0627\u062A\u0647\u0627",enabled:"\u0625\u0634\u0639\u0627\u0631\u0627\u062A \u0627\u0644\u0623\u062E\u0628\u0627\u0631 \u0648\u0627\u0644\u0625\u0639\u0644\u0627\u0646\u0627\u062A \u0645\u0641\u0639\u0651\u0644\u0629 \u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632"},citizen:{title:"\u0625\u0634\u0639\u0627\u0631\u0627\u062A \u0637\u0644\u0628 \u0627\u0644\u0645\u0648\u0627\u0637\u0646",description:"\u0623\u062F\u062E\u0644 \u0628\u064A\u0627\u0646\u0627\u062A \u0645\u062A\u0627\u0628\u0639\u0629 \u0637\u0644\u0628\u0643 \u0644\u064A\u0635\u0644\u0643 \u062A\u0646\u0628\u064A\u0647 \u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632 \u0639\u0646\u062F\u0645\u0627 \u062A\u062D\u062F\u0651\u062B \u0627\u0644\u062C\u0647\u0629 \u062D\u0627\u0644\u062A\u0647.",example:"\u064A\u0648\u062C\u062F \u062A\u062D\u062F\u064A\u062B \u0639\u0644\u0649 \u0637\u0644\u0628\u0643",enabled:"\u062A\u0645 \u062A\u0641\u0639\u064A\u0644 \u0625\u0634\u0639\u0627\u0631\u0627\u062A \u0627\u0644\u0637\u0644\u0628 \u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632"},staff:{title:"\u0625\u0634\u0639\u0627\u0631\u0627\u062A \u0627\u0644\u0645\u0631\u0627\u0633\u0644\u0627\u062A \u0648\u0627\u0644\u0625\u062D\u0627\u0644\u0627\u062A",description:"\u064A\u0635\u0644\u0643 \u062A\u0646\u0628\u064A\u0647 \u0639\u0646\u062F \u0648\u0631\u0648\u062F \u0645\u0631\u0627\u0633\u0644\u0629 \u0623\u0648 \u0625\u062D\u0627\u0644\u0629 \u0625\u0644\u0649 \u062D\u0633\u0627\u0628\u0643. \u0627\u0636\u063A\u0637 \u0639\u0644\u0649 \u0627\u0644\u062A\u0646\u0628\u064A\u0647 \u0644\u0641\u062A\u062D \u0627\u0644\u0645\u0631\u0627\u0633\u0644\u0629.",example:"\u0644\u062F\u064A\u0643 \u0645\u0631\u0627\u0633\u0644\u0629 \u062C\u062F\u064A\u062F\u0629 \u0623\u0648 \u0625\u062D\u0627\u0644\u0629",enabled:"\u062A\u0645 \u062A\u0641\u0639\u064A\u0644 \u0625\u0634\u0639\u0627\u0631\u0627\u062A \u0627\u0644\u0645\u0631\u0627\u0633\u0644\u0627\u062A \u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632"},operations:{title:"\u0625\u0634\u0639\u0627\u0631\u0627\u062A \u063A\u0631\u0641 \u0627\u0644\u0639\u0645\u0644\u064A\u0627\u062A",description:"\u064A\u0635\u0644\u0643 \u062A\u0646\u0628\u064A\u0647 \u0639\u0646\u062F\u0645\u0627 \u064A\u064F\u0633\u0646\u062F \u0625\u0644\u064A\u0643 \u0628\u0644\u0627\u063A \u0641\u064A \u063A\u0631\u0641 \u0627\u0644\u0639\u0645\u0644\u064A\u0627\u062A.",example:"\u0623\u064F\u0633\u0646\u062F \u0625\u0644\u064A\u0643 \u0628\u0644\u0627\u063A",enabled:"\u062A\u0645 \u062A\u0641\u0639\u064A\u0644 \u0625\u0634\u0639\u0627\u0631\u0627\u062A \u063A\u0631\u0641 \u0627\u0644\u0639\u0645\u0644\u064A\u0627\u062A \u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632"}},fn=new URLSearchParams(location.search).get("channel"),dn=document.referrer?new URL(document.referrer):null,m=Object.hasOwn(pn,fn)?fn:dn?.origin===location.origin&&dn.pathname.startsWith("/citizen")?"citizen":"public",ue=pn[m],L=m==="public",F=!!window.AbyanMobile,Xe="abyan-push-confirmed-"+m,gn="\u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062A \u0645\u062D\u0638\u0648\u0631\u0629. \u0627\u0641\u062A\u062D \u0625\u0639\u062F\u0627\u062F\u0627\u062A \u0627\u0644\u0645\u0648\u0642\u0639 \u0628\u062C\u0648\u0627\u0631 \u0627\u0644\u0639\u0646\u0648\u0627\u0646\u060C \u0648\u0627\u062E\u062A\u0631 \xAB\u0627\u0644\u0633\u0645\u0627\u062D\xBB \u0644\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062A\u060C \u062B\u0645 \u0627\u0631\u062C\u0639 \u0625\u0644\u0649 \u0647\u0630\u0647 \u0627\u0644\u0635\u0641\u062D\u0629.",bn="\u0625\u0634\u0639\u0627\u0631\u0627\u062A \u0627\u0644\u0648\u064A\u0628 \u063A\u064A\u0631 \u0645\u062A\u0627\u062D\u0629 \u0641\u064A \u0647\u0630\u0627 \u0627\u0644\u0645\u062A\u0635\u0641\u062D. \u0627\u0641\u062A\u062D \u0627\u0644\u0628\u0648\u0627\u0628\u0629 \u0641\u064A \u0645\u062A\u0635\u0641\u062D \u064A\u062F\u0639\u0645 \u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062A \u0623\u0648 \u0641\u064A \u062A\u0637\u0628\u064A\u0642 \u0623\u0628\u064A\u0646.",R=!1,le=!1,he=!1,P=F||"Notification"in window,B=0;try{let e=L?localStorage.getItem(Xe):null;le=e==="yes",he=e==="yes"||e==="no"}catch{}var Ye=l("permission-note"),de=l("feedback"),ce=l("activate"),fe=l("remove");document.title=l("heading").textContent=ue.title;l("enabled-text").textContent=ue.enabled;if(!L){l("description").textContent=ue.description,l("examples").hidden=!0,l("headline").textContent=ue.example;let e=l("related");e.href="/push/?channel=public",e.textContent="\u0625\u0634\u0639\u0627\u0631\u0627\u062A \u0627\u0644\u0623\u062E\u0628\u0627\u0631 \u0648\u0627\u0644\u0625\u0639\u0644\u0627\u0646\u0627\u062A \u2190"}var un=l("citizen-fields");un.hidden=un.disabled=m!=="citizen";for(let e of l("examples").querySelectorAll("button"))e.addEventListener("click",()=>{for(let t of l("examples").querySelectorAll("button"))t.setAttribute("aria-pressed",String(t===e));l("headline").textContent=e.dataset.example==="news"?"\u062A\u0631\u0628\u064A\u0629 \u0623\u0628\u064A\u0646 \u062A\u062A\u0627\u0628\u0639 \u0645\u0631\u0627\u062C\u0639\u0629 \u0645\u0644\u0641\u0627\u062A \u0645\u0633\u062A\u062D\u0642\u0627\u062A \u0627\u0644\u0645\u0639\u0644\u0645\u064A\u0646":"\u0641\u0631\u0635\u0629 \u062A\u0637\u0648\u0639 \u0644\u062F\u0649 \u0645\u0624\u0633\u0633\u0629 \u0634\u0628\u0627\u0628 \u0623\u0628\u064A\u0646"});function v(){let e=!F&&window.Notification?.permission==="denied",t=le&&P&&!e&&(F||Notification.permission==="granted");l("enabled").hidden=!t,ce.hidden=L&&t||e||!P,ce.disabled=R||ce.hidden,m==="citizen"&&(ce.textContent=t?"\u062A\u0641\u0639\u064A\u0644 \u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062A \u0644\u0637\u0644\u0628 \u0622\u062E\u0631":"\u062A\u0641\u0639\u064A\u0644 \u0625\u0634\u0639\u0627\u0631\u0627\u062A \u0627\u0644\u0637\u0644\u0628"),fe.hidden=!(P&&!e&&(t||!he&&(F||!L&&Notification.permission==="granted"))),fe.disabled=R||fe.hidden,fe.textContent=m==="citizen"?"\u0625\u064A\u0642\u0627\u0641 \u0625\u0634\u0639\u0627\u0631\u0627\u062A \u062C\u0645\u064A\u0639 \u0637\u0644\u0628\u0627\u062A\u064A \u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632":"\u0625\u064A\u0642\u0627\u0641 \u0625\u0634\u0639\u0627\u0631\u0627\u062A \u0647\u0630\u0647 \u0627\u0644\u0641\u0626\u0629",Ye.textContent=P?e?gn:"":bn,Ye.hidden=!Ye.textContent,W.setAttribute("aria-busy",String(R))}function Qe(e){le=e,he=!0;try{L&&localStorage.setItem(Xe,e?"yes":"no")}catch{}}async function mn(){if(R||F){v();return}let e=++B;try{let t="Notification"in window&&await qe();if(e!==B||(P=t,v(),!t||Notification.permission!=="granted"||!L))return;let n=await navigator.serviceWorker.getRegistration("/push/");if(!n||!await n.pushManager.getSubscription()){e===B&&(Qe(!1),v());return}let r=await Je(Ge(hn),{vapidKey:ln,serviceWorkerRegistration:n}),i=await fetch("/api/push/subscription/status",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({token:r}),cache:"no-store"});if(!i.ok)throw Error();let o=await i.json();e===B&&typeof o.subscribed=="boolean"&&(Qe(o.subscribed),v())}catch{e===B&&(de.textContent="\u062A\u0639\u0630\u0651\u0631 \u062A\u062D\u062F\u064A\u062B \u062D\u0627\u0644\u0629 \u0627\u0644\u0627\u0634\u062A\u0631\u0627\u0643. \u064A\u0645\u0643\u0646\u0643 \u0625\u0639\u0627\u062F\u0629 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0639\u0646\u062F \u0639\u0648\u062F\u0629 \u0627\u0644\u0627\u062A\u0635\u0627\u0644.")}}function uo(e){return new Promise((t,n)=>{let r=window.AbyanMobile,i=setTimeout(()=>{r.onmessage=null,n(Error("\u0627\u0646\u062A\u0647\u062A \u0645\u0647\u0644\u0629 \u0627\u0644\u0627\u062A\u0635\u0627\u0644 \u0628\u0627\u0644\u062A\u0637\u0628\u064A\u0642."))},6e4);r.onmessage=({data:o})=>{clearTimeout(i),r.onmessage=null,typeof o=="string"&&o.startsWith("token:")?t(o.slice(6)):n(Error(o==="denied"?"\u0627\u0633\u0645\u062D \u0644\u0644\u062A\u0637\u0628\u064A\u0642 \u0628\u0639\u0631\u0636 \u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062A.":"\u062A\u0639\u0630\u0651\u0631 \u062A\u0633\u062C\u064A\u0644 \u0627\u0644\u062C\u0647\u0627\u0632 \u0644\u062F\u0649 \u062E\u062F\u0645\u0629 \u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062A."))},r.postMessage(e?"unsubscribe":"subscribe")})}W.addEventListener("submit",async e=>{if(e.preventDefault(),R)return;let t=e.submitter?.value==="remove",n=m==="staff"?"abyan_gov_token":m==="operations"?"abyan-operations-session":"";R=!0,++B,v();try{let r=n&&sessionStorage.getItem(n);if(!t&&n&&!r)throw Error("\u0633\u062C\u0651\u0644 \u0627\u0644\u062F\u062E\u0648\u0644 \u0625\u0644\u0649 \u0627\u0644\u0645\u0646\u0635\u0629 \u0627\u0644\u0645\u0639\u0646\u064A\u0629 \u062B\u0645 \u0627\u0641\u062A\u062D \u0625\u0639\u062F\u0627\u062F \u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062A \u0645\u0646 \u0627\u0644\u062A\u0628\u0648\u064A\u0628 \u0646\u0641\u0633\u0647.");let i={channel:m};if(!t&&m==="citizen"){i.reference=W.elements.reference.value.trim().toUpperCase();let s=W.elements.secret.value.trim();if(!i.reference||!s)throw Error("\u0623\u062F\u062E\u0644 \u0631\u0642\u0645 \u0627\u0644\u0637\u0644\u0628 \u0648\u0628\u064A\u0627\u0646\u0627\u062A \u0627\u0644\u0645\u062A\u0627\u0628\u0639\u0629.");i[i.reference.startsWith("CIT-")?"code":"phone"]=s}if(de.textContent="\u062C\u0627\u0631\u064D \u0627\u0644\u0627\u062A\u0635\u0627\u0644 \u0628\u062E\u062F\u0645\u0629 \u0627\u0644\u0625\u0634\u0639\u0627\u0631\u0627\u062A\u2026",F)i.token=await uo(t);else{if(!P)throw Error(bn);if(!t&&Notification.permission!=="granted"){let c=await Notification.requestPermission();if(c!=="granted")throw Error(c==="denied"?"\u0644\u0645 \u064A\u064F\u0641\u0639\u0651\u0644 \u0627\u0644\u0627\u0634\u062A\u0631\u0627\u0643.":"\u0644\u0645 \u064A\u064F\u0641\u0639\u0651\u0644 \u0627\u0644\u0627\u0634\u062A\u0631\u0627\u0643. \u064A\u0645\u0643\u0646\u0643 \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629 \u0645\u062C\u062F\u062F\u064B\u0627 \u0639\u0646\u062F\u0645\u0627 \u062A\u0643\u0648\u0646 \u062C\u0627\u0647\u0632\u064B\u0627.")}if(Notification.permission!=="granted")throw Error(gn);let s=await navigator.serviceWorker.register("/push/worker.js",{scope:"/push/"});s.active||await navigator.serviceWorker.ready,i.token=await Je(Ge(hn),{vapidKey:ln,serviceWorkerRegistration:s})}let o=await fetch("/api/push/subscription",{method:t?"DELETE":"POST",headers:{"Content-Type":"application/json",...r?{Authorization:"Bearer "+r}:{}},body:JSON.stringify(i)});if(!o.ok)throw Error(o.status===403?"\u062A\u0639\u0630\u0631 \u0627\u0644\u062A\u062D\u0642\u0642 \u0645\u0646 \u0627\u0644\u062D\u0633\u0627\u0628 \u0623\u0648 \u0628\u064A\u0627\u0646\u0627\u062A \u0645\u062A\u0627\u0628\u0639\u0629 \u0627\u0644\u0637\u0644\u0628.":"\u062A\u0639\u0630\u0651\u0631 \u062D\u0641\u0638 \u0627\u0644\u062A\u063A\u064A\u064A\u0631. \u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629.");Qe(!t),de.textContent=t?"\u0623\u064F\u0648\u0642\u0641\u062A \u0625\u0634\u0639\u0627\u0631\u0627\u062A \u0647\u0630\u0647 \u0627\u0644\u0641\u0626\u0629 \u0639\u0644\u0649 \u0647\u0630\u0627 \u0627\u0644\u062C\u0647\u0627\u0632.":"\u0627\u0643\u062A\u0645\u0644 \u062A\u0641\u0639\u064A\u0644 \u0627\u0644\u0627\u0634\u062A\u0631\u0627\u0643.",m==="citizen"&&W.reset()}catch(r){de.textContent=r instanceof TypeError?"\u062A\u0639\u0630\u0631 \u0627\u0644\u0627\u062A\u0635\u0627\u0644. \u062A\u062D\u0642\u0651\u0642 \u0645\u0646 \u0627\u0644\u0634\u0628\u0643\u0629 \u0648\u0623\u0639\u062F \u0627\u0644\u0645\u062D\u0627\u0648\u0644\u0629.":r.message}finally{R=!1,v()}});v();mn();window.addEventListener("focus",()=>void mn());window.addEventListener("storage",e=>{e.key===Xe&&(le=e.newValue==="yes",he=e.newValue!==null,v())});
/*! Bundled license information:

@firebase/util/dist/postinstall.mjs:
@firebase/util/dist/index.esm.js:
  (**
   * @license
   * Copyright 2025 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
@firebase/logger/dist/esm/index.esm.js:
@firebase/messaging/dist/esm/index.esm.js:
@firebase/messaging/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2017 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/util/dist/index.esm.js:
@firebase/util/dist/index.esm.js:
  (**
   * @license
   * Copyright 2022 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/util/dist/index.esm.js:
  (**
   * @license
   * Copyright 2017 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
  (**
   * @license
   * Copyright 2021 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/util/dist/index.esm.js:
@firebase/component/dist/esm/index.esm.js:
@firebase/app/dist/esm/index.esm.js:
@firebase/app/dist/esm/index.esm.js:
@firebase/app/dist/esm/index.esm.js:
@firebase/installations/dist/esm/index.esm.js:
@firebase/installations/dist/esm/index.esm.js:
@firebase/messaging/dist/esm/index.esm.js:
@firebase/messaging/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2019 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/util/dist/index.esm.js:
firebase/app/dist/esm/index.esm.js:
@firebase/messaging/dist/esm/index.esm.js:
@firebase/messaging/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2020 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/util/dist/index.esm.js:
  (**
   * @license
   * Copyright 2021 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
  (**
   * @license
   * Copyright 2025 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/app/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2019 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
  (**
   * @license
   * Copyright 2023 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/app/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2021 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
  (**
   * @license
   * Copyright 2019 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/installations/dist/esm/index.esm.js:
@firebase/installations/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2019 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
  (**
   * @license
   * Copyright 2020 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/messaging/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2019 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
  (**
   * @license
   * Copyright 2018 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except
   * in compliance with the License. You may obtain a copy of the License at
   *
   * http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software distributed under the License
   * is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express
   * or implied. See the License for the specific language governing permissions and limitations under
   * the License.
   *)
  (**
   * @license
   * Copyright 2017 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/messaging/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2020 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
  (**
   * @license
   * Copyright 2026 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
  (**
   * @license
   * Copyright 2019 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
  (**
   * @license
   * Copyright 2017 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)

@firebase/messaging/dist/esm/index.esm.js:
@firebase/messaging/dist/esm/index.esm.js:
  (**
   * @license
   * Copyright 2026 Google LLC
   *
   * Licensed under the Apache License, Version 2.0 (the "License");
   * you may not use this file except in compliance with the License.
   * You may obtain a copy of the License at
   *
   *   http://www.apache.org/licenses/LICENSE-2.0
   *
   * Unless required by applicable law or agreed to in writing, software
   * distributed under the License is distributed on an "AS IS" BASIS,
   * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   * See the License for the specific language governing permissions and
   * limitations under the License.
   *)
*/
