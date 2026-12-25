
# SlowCubers: kompleto nga build plan
2026-12-17 · @Jimboy Cantila

## Sumaryo
Ang SlowCubers kay cubing site para sa tibuok Pilipinas (bukas sa global) sa cubers.jimcan.net, nga adunay timer, stats, leaderboards, WCA claim ug store listings, ug Google o Facebook ra ang login.
- **Hosting:** SvelteKit (adapter-node) sa server, sa luyo sa Cloudflare tunnel, 256 MB nga memory cap. Ang database kay Supabase Postgres (free tier) aron walay database nga mokaon og RAM sa server.
- **Login:** Better Auth (parehas sa imong ubang apps) nga Google ug Facebook ra. Walay password, walay email magic link.
- **WCA:** OAuth para mapamatud-an nga imo ang WCA ID; ang official PH ranks gikan sa public results export, uban ang attribution.
- **Ranks:** ang “Practice” boards kay gikan sa timer solves nga adunay signed scramble ra; ang top 10 kinahanglan og video. Lahi ang “Official WCA” board.
- **Inspection:** WCA-style 15 segundos sa timer (warnings sa 8 ug 12, +2 ug DNF), ug moderation queue para sa solves, video, listings, profiles ug reports.
- **Store:** listings ra, walay bayad sa site; 18 pataas ra maka-post.
- **Privacy:** walay birthday; age bracket ra (13–17 o 18+). 13 pataas ra maka-account. School opt-in. Naay data export ug delete.
- **Tests:** Vitest (unit ug integration sa PGlite), Playwright (end-to-end sa desktop ug phone), axe accessibility, k6 load test nga sulod sa 256 MB.
- **Phases:** 7 ka phases ug 2 ka gates (private beta ug public launch).


## Mga assumption nga pwede nimo usbon
Kini ang mga desisyon nga akong gihimo para nimo; usba lang ang dili mohaum.
- English ang UI sa v1; ang Bisaya ug Tagalog nga translation sunod na. Ang FB posts pwede Bisaya.
- Ang 17 ka WCA events tanan naa sa timer (cubing.js). Ang BLD events walay inspection.
- Ang minimum age kay 13, kay mao man ang minimum sa Google ug Facebook accounts. Ang ubos sa 13 pwede mogamit sa timer bisan walay account; sa ilang browser ra ma-save ang solves.
- Ang lugar gikan sa PSGC (Philippine Standard Geographic Code): region, province, city o municipality. Ang ubang nasod country ra sa sinugdanan.
- Ang school list magsugod nga walay sulod; ang members ang mo-request ug ang moderator ang mo-approve.
- Ang top 10 sa matag Practice board kinahanglan og video proof; kung walay video sulod sa 7 ka adlaw, “pending” ra ang rank.
- Ikaw ang admin ug Data Protection Officer sa sinugdanan, uban sa 2 o 3 ka moderators gikan sa FB group.
- Ang site kay proprietary (imo). Ang cubing.js gamiton ubos sa MPL-2.0; walay code gikan sa csTimer.
- Ang TNoodle Rust port dili kabahin niini nga plano. Usa ra ka swap-in point: ang scramble provider kay usa ka interface, busa ilisan ra kung mopasar na ang port sa tests.
- Libre ang tanan sa sinugdanan: Supabase free tier, Cloudflare tunnel, ug subdomain sa jimcan.net. Moadto sa slowcubers.com uban ang redirects kung mapalit na.


## Stack ug hosting
Ang app mismo naa sa server sulod sa 256 MB, ug ang database, photos ug bug-at nga trabaho naa sa gawas o sa lahi nga job nga adunay kaugalingong limit.
| Bahin | Pili | Ngano |
|---|---|---|
| App | SvelteKit 3, Svelte 5, TypeScript, Tailwind 4, lucide, adapter-node (ang scaffold) | Naa na; parehas sa imong ubang apps |
| Proseso | slowcubers.service sa 127.0.0.1:3007, MemoryMax 256M, Cloudflare tunnel | Naa na; target nga RSS ubos sa 150 MB |
| Database | Supabase Postgres, free tier, pinaagi sa pooler (port 6543), Drizzle ORM ug migrations | Walay RAM sa server; window functions para sa ranks. Ang free tier: 500 MB database, 1 GB storage, 5 GB egress, ug ma-pause human sa 1 ka semana nga walay activity ([Supabase pricing](https://supabase.com/pricing)) |
| Auth | Better Auth, Google ug Facebook providers, Generic OAuth plugin para sa WCA | Parehas sa imong ubang apps; ang sessions naa sa Postgres |
| Photos | Supabase Storage, private bucket, signed URLs | Ang browser mo-compress ngadto sa WebP, max 1600 px, ubos sa 300 KB |
| Timer data | IndexedDB (Dexie) sa browser, sync ngadto sa server | Mogana bisan offline |
| Scrambles | cubing.js sa Web Worker (practice), ug scramble pool sa database (ranked) | Tan-awa ang Anti-cheat |
| Bot check | Cloudflare Turnstile sa report, listing ug claim forms | Libre; walay dugang RAM |
| Jobs | systemd user timers nga adunay MemoryMax 300M ug nice 10 | Ang WCA import ug scramble pool dili mosulod sa web process |
| Backups | Daily pg_dump ngadto sa restic (ang plano sa server-ops) | Ang free tier walay point-in-time restore |

Mga job:
- **wca-import** (adlaw-adlaw, 4:00 AM Manila): tan-awon ang `export_date` sa [/api/v0/export/public](https://www.worldcubeassociation.org/api/v0/export/public); kung bag-o, i-download ang TSV, i-stream (dili i-load tanan), ug i-upsert ang PH persons ug ilang ranks ra.
- **scramble-pool** (kada oras): pun-on ang pool hangtod 500 ka scrambles kada event.
- **leaderboard-refresh** (kada 5 minutos): i-refresh ang materialized views sa ranks.
- **weekly-post** (Lunes 6:00 AM): himoon ang ranking image ug caption para sa FB group.
- **purge** (adlaw-adlaw): tangtangon ang na-delete nga accounts human sa 7 ka adlaw ug ang expired listings human sa 90 ka adlaw.

Ang mga job mismo mopugong sa Supabase nga ma-pause, kay adlaw-adlaw sila mo-query.

## Mga page ug function
Ang 20 ka routes sa ubos ang tibuok site; ang usa ka page “done” ra kung mopasar ang tanang acceptance criteria niini sa Playwright.
| Route | Unsa ang buhaton | Acceptance criteria |
|---|---|---|
| `/` (Timer) | Timer, scramble, event picker, session, Ao5/Ao12 | Mogana bisan walay login ug offline; ang solve ma-save sulod sa 50 ms; ang scramble makita una mag-start; space ug touch parehas mogana |
| `/stats` | Single, mo3, Ao5, Ao12, Ao50, Ao100, mean, PB history graph, solve list | Ang Ao5 mosunod sa WCA (tangtangon ang best ug worst); ang Ao12 pataas tangtangon ang 5% sa matag kilid (minimum 1); ang average mahimong DNF kung mas daghan ang DNF kaysa sa natangtang; edit ug delete sa solve |
| `/login` | Google ug Facebook buttons ra | Walay password field; ang balik nga user mosulod sa wala pay 3 ka clicks; ang error mopakita og rason ug retry |
| `/welcome` | Onboarding: handle, display name, age bracket, country/lugar, privacy | Dili makasulod sa ubang pages hangtod mahuman; ang ubos sa 13 dili makapadayon ug walay data nga ma-save |
| `/u/[handle]` | Public profile: PBs, WCA badge, ranks, listings | Ang minors display name ra; ang school makita ra kung opt-in; 404 sa banned o deleted |
| `/me/profile`, `/me/privacy`, `/me/theme`, `/me/login` | Profile; privacy toggles; theme; linked accounts ug log out. Ang `/more` adunay card sa matag usa | Ma-link ug ma-unlink ang Google/Facebook; dili ma-unlink ang katapusan nga login |
| `/me/wca` | WCA claim ug unlink | Tan-awa ang WCA claim section; ang tanang conflict cases adunay klarong mensahe |
| `/me/data` | Download data (JSON) ug delete account | Ang export naa sulod sa 1 minuto; ang delete mangayo og fresh login ug mo-type sa handle |
| `/leaderboards` | Practice boards: event, single/average, scope, period | Filters naa sa URL (ma-share); 50 kada page; ang pending rows adunay label |
| `/leaderboards/official` | WCA PH ranks gikan sa export | Ang attribution ug “as of” date makita sa matag page |
| `/store` | Listings: search, filter (event, brand, condition, presyo, lugar) | Ang expired ug hidden dili makita; mobile grid 2 ka columns |
| `/store/new`, `/store/[id]/edit` | Paghimo ug pag-edit og listing | 18+ ra; 1 hangtod 4 ka real photos; ang presyo sa PHP; Turnstile |
| `/store/[id]` | Listing detail, Messenger link, safety tips, report | Ang safety tips makita kanunay; ang Messenger link mo-abli sa m.me |
| `/store/mine` | Akong listings ug transactions | Mark sold, renew, ug mo-confirm sa transaction para sa rating |
| `/report` (modal) | Report sa solve, profile, listing o rating | Reason gikan sa listahan ug optional nga nota; 10 ka reports kada adlaw kada user |
| `/mod` | Moderation queue | Moderators ra; ang matag desisyon adunay rason ug ma-log |
| `/admin` | Users, roles, bans, schools, places, jobs status, audit log | Admin ra; ang role change mangayo og fresh login |
| `/privacy`, `/privacy/kids`, `/terms` | Privacy notice (adult ug kid version), terms, store rules | Ma-link gikan sa footer ug login page; adunay “last updated” date |
| `/data-deletion` | Instructions ug status page sa Facebook data deletion | Ang confirmation code gikan sa Facebook callback mopakita sa status |
| `/api/*` | Solves sync, scrambles, reports, Facebook callback, health | Rate limited; validated tanan gamit Zod; `/api/health` para sa stats app |


## UI/UX
Phone ang una nga gidisenyohan (360 px nga gilapdon), kay didto ang kadaghanan sa mga cuber; ang desktop kay mas lapad ra nga bersyon.
**Layout**
- **Phone:** bottom tab bar nga adunay 5: Timer, Stats, Ranks, Store, Me. Ang timer page walay laing makita samtang nagdagan ang oras.
- **Desktop (1024 px pataas):** left sidebar nga navigation; sa timer page, ang solve list ug stats naa sa tuo.
- **Timer screen:** scramble sa ibabaw (dako nga monospace, ma-tap aron mo-zoom), dako kaayo nga oras sa tunga, Ao5/Ao12/PB sa ubos, ug ang scramble preview (cubing.js twisty player) nga ma-tago.
- **Brand:** usa ka accent color (teal), Inter para sa text ug JetBrains Mono para sa oras ug scrambles; parehas nga components sa imong ubang apps aron paspas ang build.

**Light ug dark**
- Mosunod sa system setting ang default, ug adunay toggle sa Me (system, light, dark).
- Tanang kolor gikan sa CSS variables; ang contrast moabot sa 4.5:1 sa text ug 3:1 sa icons sa duha ka themes.

**Accessibility (WCAG 2.2 AA)**
- Ang tibuok site magamit gamit ang keyboard ra; makita kanunay ang focus ring.
- Ang timer kay usa ka dako nga button nga adunay `aria-live` nga mo-anunsyo sa oras human sa solve, dili samtang nagdagan.
- Ang inspection warnings sa 8 ug 12 segundos adunay tingog, vibration ug text, dili kolor ra.
- Touch targets 44 px pataas; ang `prefers-reduced-motion` mopalong sa animations.
- Ang charts adunay table nga alternatibo para sa screen readers.

**Mga state sa matag page**
| State | Unsa ang makita |
|---|---|
| Empty | Usa ka linya nga nagpasabot ug usa ka button sa sunod nga lakang (“Wala pay solves. Pindota ang space aron magsugod.”) |
| Loading | Skeleton nga parehas og porma sa sulod; walay spinner nga mo-takop sa tibuok page |
| Offline | Banner nga “Offline ka. Ma-save ang imong solves ug mo-sync inig balik sa internet.” |
| Error | Unsa ang nahitabo, unsa ang buhaton, ug “Sulayi pag-usab”; ang error ID para sa report |
| Pending | Label nga “Pending video” o “Under review” uban ang tooltip nga nagpasabot |
| Banned o hidden | Ang owner makakita sa rason ug sa appeal button; ang uban 404 |


## Timer ug inspection
Ang timer mosunod sa WCA inspection: 15 segundos sa pagtan-aw sa cube, pasidaan sa 8 ug 12 segundos, +2 kung nagsugod ka sa 15 hangtod 16.99 segundos, ug DNF kung 17 segundos pataas. Mahimo kining i-off sa settings para sa practice, pero ang ranked solves kanunay naay inspection gawas sa BLD.
Sa keyboard, space ang gamiton; sa phone, ang bisan asang bahin sa screen. Ang 0.3 s nga hold mopugong sa sayop nga pagsugod, ug ang kolor dili lang ang timaan: naay text ug vibration usab para sa color-blind ug sa mga dili makakita og maayo.

## Data model
Ang sentro kay ang `solves`; ang PBs ug ranks gikuha gikan niini, ug ang Better Auth tables (`user`, `session`, `account`, `verification`) lahi sa `profiles`.
| Table | Importante nga columns | Nota |
|---|---|---|
| user, session, account | Better Auth; `account.provider_id` = google, facebook o wca | Ang WCA account wala dinhi; naa sa `wca_links` |
| profiles | user_id, handle, display_name, age_bracket (13_17, 18_plus), country_code, psgc_code, school_id, show_school, theme, role (member, mod, admin), status (active, limited, banned, deleted) | Walay birthday, walay full address, walay phone |
| places | psgc_code, name, level (region, province, city), parent_code | Seeded gikan sa PSA PSGC file |
| schools | id, name, psgc_code, status (pending, approved) | Ang member mo-request, ang mod mo-approve |
| events | id (333, 222, 444 … 333bf, 333fm), name, has_inspection, ranked | Parehas sa WCA event IDs |
| scramble_pool | id, event_id, scramble, created_at, issued_at, issued_to | Gikan sa scramble-pool job |
| sessions | id, user_id, event_id, name, created_at | Practice sessions |
| solves | id, user_id, event_id, session_id, time_ms, penalty (none, plus2, dnf), inspection_ms, scramble, scramble_token, source (timer, manual, offline), ranked, flagged, created_at, client_id | `client_id` aron dili madoble ang sync |
| personal_bests | user_id, event_id, kind (single, ao5, ao12), value_ms, solve_ids, achieved_at, status (ok, pending_video, rejected) | PB history |
| rank_practice (materialized view) | event_id, kind, scope (country, region, province, city, school), scope_code, period (week, month, all), rank, user_id, value_ms | I-refresh kada 5 minutos |
| proofs | pb_id, video_url, submitted_at, reviewed_by, verdict, note | Para sa top 10 |
| wca_links | user_id, wca_id, wca_user_id, status (active, unlinked, revoked), verified_at, unlinked_at | Unique ang `wca_id` kung active |
| wca_persons, wca_ranks | wca_id, name, country, event_id, best_single, best_average, country_rank, export_date | Gikan sa export; PH ra |
| listings | id, seller_id, title, event_id, brand, model, condition, price_php, psgc_code, messenger_url, status (draft, active, sold, expired, hidden), expires_at | Walay payment fields |
| listing_photos | listing_id, path, order | Max 4 |
| transactions | listing_id, buyer_id, seller_confirmed_at, buyer_confirmed_at | Kinahanglan ang duha usa mo-rate |
| seller_ratings | transaction_id, rater_id, seller_id, stars, comment | Usa ka rating kada transaction |
| reports | id, target_type, target_id, reporter_id, reason, note, status, handled_by, handled_at | Solves, profiles, listings, ratings |
| mod_actions | id, mod_id, target_type, target_id, action, reason, expires_at | Ang tanan nga desisyon |
| appeals | mod_action_id, user_id, message, status, decided_by | Usa ka appeal kada action |
| consents | user_id, kind (privacy, kids_notice, school_guardian, store_rules), version, accepted_at | Version sa notice nga gi-uyonan |
| data_requests | id, user_id o fb_user_id, kind (export, delete, fb_delete), confirmation_code, status, created_at, done_at | Para sa `/data-deletion` status |
| audit_log | id, actor_id, action, target, ip_hash, created_at | Admin ug security events; 1 ka tuig |

Mga lagda sa database:
- Tanang query moagi sa SvelteKit server; ang database dili ma-access gikan sa browser, ug naka-on gihapon ang Row Level Security nga walay public policy.
- Index sa `solves (user_id, event_id, created_at)` ug `solves (event_id, ranked, time_ms)`.
- Kada solve mga 150 bytes; ang 500 MB moigo sa mga 1.5 milyon ka solves uban ang indexes. Kung moabot na sa 70%, ang daan nga unranked solves i-archive ngadto sa compressed file kada user.


## Login: Google ug Facebook ra
Walay password ug walay kaugalingong account system; ang member mo-login sa Google o Facebook, ug ang duha pwede i-link sa usa ka SlowCubers account.
**Unang login**
- Pindot sa “Continue with Google” o “Continue with Facebook”. Scopes: Google `openid email profile`; Facebook `public_profile email` ra. Kini nga duha sa Facebook dili kinahanglan og App Review ([Meta permissions](https://developers.facebook.com/documentation/facebook-login/guides/permissions/review)).
- Ang Better Auth mohimo og `user` ug `account`. Ang ngalan ug email ra ang among kuhaon; ang profile photo dili i-save (initials avatar ra).
- Adto sa `/welcome`: handle, display name, age bracket (13–17 o 18+), lugar, ug pag-uyon sa privacy notice. Kung “ubos sa 13” ang pili, tangtangon dayon ang account ug ipakita ang timer nga walay account.

**Linking ug conflicts**
- **Explicit linking ra:** naka-on ang `disableImplicitLinking`, busa ang Facebook login nga parehas og email sa usa ka Google account dili mo-link sa iyang kaugalingon. Ipakita: “Naa nay account nga naggamit niini nga email. Mo-login sa Google, dayon i-link ang Facebook sa Login ubos sa More.” Rason: lisod mapamatud-an ang email sa Facebook, ug ang auto-link mahimong account takeover ([Better Auth accounts](https://better-auth.com/docs/concepts/users-accounts)).
- **Link sa Login:** “Link Facebook” o “Link Google” sa `/me/login` (`linkSocial`). Kung ang Google o Facebook account naka-link na sa laing SlowCubers user, mapakyas kini uban ang mensahe ug walay mausab.
- **Facebook nga walay email** (phone-only nga account): `allowDifferentEmails` on; butangan og placeholder nga email nga dili mapadad-an, ug walay feature nga nanginahanglan og email.
- **Unlink:** pwede kung naa pay laing login method; ang katapusan dili ma-unlink (`allowUnlinkingAll` off).

**Sessions ug security**
- Cookie session (httpOnly, Secure, SameSite=Lax), 30 ka adlaw, mo-renew kung gigamit. “Log out sa tanang devices” sa `/me/login`.
- Fresh login (sulod sa 10 minutos) kinahanglan sa: delete account, WCA unlink, role change, ug pag-unlink og provider.
- Rate limit sa auth routes: 10 ka sulay kada minuto kada IP.

**Pag-delete sa account**
- `/me/data` → “Delete account” → fresh login → i-type ang handle.
- Dayon: tago ang profile, solves, ranks ug listings; logout sa tanang sessions; i-unlink ang WCA ID.
- Human sa 7 ka adlaw: tangtangon tanan sa database ug photos sa storage. Ang mod_actions ug audit_log magpabilin nga walay ngalan (user ID ra) para sa abuse records. Ang backups mo-expire sulod sa 30 ka adlaw.
- Kung mo-login pag-usab sulod sa 7 ka adlaw, pwede i-restore.

**Facebook data deletion callback**
- Ang Meta mopadala og POST nga adunay `signed_request` (HMAC-SHA256 gamit ang app secret). Ang `user_id` niini ang among pangitaon, dayon sugdan ang parehas nga deletion. Ang tubag kay JSON nga adunay `url` sa status page ug `confirmation_code` ([Meta data deletion callback](https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback)).
- Status page: `/data-deletion?code=...`, nga mopakita og “received”, “in progress” o “done”.
- Kung ang Facebook ra ang login sa user, tibuok account ang ma-delete; kung naa pay Google, ang Facebook link ra ang matangtang ug sultihan ang user inig sunod nga login.

**Mga kinahanglanon sa provider**
- **Google:** External ug Published nga consent screen, uban ang home page ug privacy policy sa parehas nga domain, authorized domain jimcan.net, ug domain ownership sa Google Search Console. Ang brand verification kasagaran pipila ka minutos, o 2 hangtod 3 ka business days kung manual review ([Google brand verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification)).
- **Facebook:** app nga adunay Facebook Login use case, privacy policy URL, data deletion callback URL, app icon, ug valid OAuth redirect URI `https://cubers.jimcan.net/api/auth/callback/facebook`, dayon i-Publish (Live). Sa development mode, ang mga tawo nga adunay role sa app ra ang maka-login.


## WCA account claim
Ang WCA ID ma-claim ra pinaagi sa pag-login sa WCA mismo; ang ID nga gi-type ra dili gyud tuohan, ug usa ra ka SlowCubers account ang makagunit sa usa ka WCA ID.
**Mga lakang (para sa member)**
- Adto sa Me → WCA → “Claim my WCA ID”. Ipakita una ang mubo nga pasabot: “Mo-login ka sa worldcubeassociation.org. Ang imong WCA ID, ngalan ug nasod ra ang among kuhaon.”
- I-redirect sa `https://www.worldcubeassociation.org/oauth/authorize` uban ang scope `public` ug `state` nga naka-bind sa session.
- Human mo-approve ang member, ang server mo-exchange sa code sa `/oauth/token` (apil ang `redirect_uri`), dayon motawag sa `/api/v0/me` ([WCA v0 API](https://docs.worldcubeassociation.org/knowledge_base/v0_api.html)).
- Ang `wca_id` ug WCA user `id` gikan sa response ang i-save sa `wca_links`. I-discard dayon ang token; walay ma-save nga token.
- Ipakita ang resulta: “Na-claim na ang 2019DELA01 ✓” uban ang official PBs gikan sa export (o “moabot sa sunod nga import” kung bag-o pa ang ID).

**Mga kaso ug unsa ang mahitabo**
| Kaso | Unsa ang makita sa member | Unsa ang buhaton sa system |
|---|---|---|
| Ang WCA account walay `wca_id` (wala pa maka-compete o wala pa ma-claim sa WCA) | “Ang imong WCA account wala pay WCA ID. Kung naka-compete ka na, i-claim una sa WCA site.” | Walay ma-save |
| Ang WCA ID naka-link na sa laing SlowCubers account | “Kini nga WCA ID naka-claim na sa laing account. Kung imo kini, mag-file og dispute.” | Dispute form; ang moderator ang mo-review |
| Dispute nga mapamatud-an (ang bag-ong claimer nakalogin man sa WCA) | Notification sa duha ka accounts | Ang daan nga link ma-`revoked`, ang bag-o ma-`active`; ma-log. Ang WCA login mismo ang pruweba, busa kasagaran modaog ang bag-o |
| Ang member naa nay laing WCA ID nga naka-link | “Usa ra ka WCA ID kada account. I-unlink una ang daan.” | Walay mausab |
| Ang WCA site down o error | “Dili maabot ang WCA karon. Sulayi pag-usab unya.” | Walay mausab; dili mo-retry sa iyang kaugalingon |
| Gi-cancel sa member sa WCA page | Balik sa `/me/wca` nga walay mensahe nga error | Walay mausab |
| Ang WCA ID na-merge o nausab sa WCA | Ang bag-ong ID makita human sa sunod nga claim | Ang import job mo-mark og “needs re-claim” kung mawala ang ID sa export |

**Unlink**
- Me → WCA → “Unlink”, fresh login, ug pag-confirm. Ang badge ug official PBs matangtang dayon sa profile. Ang link record mahimong `unlinked` (para sa disputes), walay laing data nga ma-save.
- Pwede ma-claim pag-usab bisan kanus-a.

**Unsa ang makita sa publiko**
- **Makita:** WCA ID (link sa WCA profile), “Verified WCA” badge, official single ug average sa matag event, ug PH rank gikan sa export.
- **Dili makita:** gender (dili i-import), birthday (wala sa export), email sa WCA.
- **Minors:** makita gihapon ang WCA ID kay public man kini sa WCA, pero makapili sila nga “itago ang WCA ID sa akong profile”.

**Official WCA (PH) board**
- Gikan sa public results export (Format 2.0.2, SQL o TSV). Kasagaran mag-update ang WCA human sa matag competition weekend ([WCA results export](https://worldcubeassociation.org/export/results)).
- Ipakita sa matag page: “This information is based on competition results owned and maintained by the World Cube Association, published at https://worldcubeassociation.org/results as of [export date].”
- Ang WCA nag-ingon nga dili officially supported ang v0 API ug mangayo nga mo-email ang third-party apps sa ilang Data Protection Committee; busa mo-email ka sa software@ ug dataprotection@ una mag-launch.


## Inspection ug moderation
Tanan nga makita sa publiko (rank, video, listing, profile, rating) moagi sa usa ka mod queue, ug ang matag desisyon adunay rason, log ug paagi sa appeal.
**Unsa ang i-review ug kanus-a**
| Butang | Kanus-a mosulod sa queue | Unsa ang tan-awon sa moderator | Mga desisyon |
|---|---|---|---|
| Solve o PB | Auto-flag (tan-awa ang Anti-cheat) o report | Scramble, oras, kasaysayan sa PBs, official WCA times | OK, unranked, i-delete sa rank |
| Top 10 video proof | Bag-ong PB nga mosulod sa top 10 sa bisan unsang board | Makita ang scramble ug ang tibuok solve; parehas ang scramble sa gi-save; ang oras sulod sa 0.5 s sa video | Approve, reject (uban ang rason) |
| Listing | Unang 3 ka listings sa bag-ong seller, report, o pulong nga gi-flag (“original” uban ang “clone”, presyo nga 1 peso) | Real photos, cube ra, presyo, contact | Publish, i-edit pa, tago |
| Profile | Report, o handle/ngalan nga gi-flag sa word list | Ngalan, avatar initials, bio | OK, i-reset ang ngalan, limit, ban |
| Rating | Report | Tinuod ba nga transaction, walay personal info | OK, tago |
| School request | Kanunay | Tinuod nga school sa husto nga lugar | Approve, i-merge, reject |

**Mga lagda sa queue**
- Gisunod ang pinakadaan una, apan ang “scam” ug “minor safety” nga reports kanunay sa ibabaw.
- Target: ma-review sulod sa 48 ka oras. Ang `/mod` mopakita sa edad sa matag item.
- Ang moderator dili maka-review sa kaugalingong solve o listing, o sa report nga siya ang naghimo.
- Ang 3 ka reports gikan sa lain-laing accounts mo-tago dayon sa listing o rating hangtod ma-review.

**Penalty ladder**
- Warning (makita sa user, walay epekto).
- Limit sa 30 ka adlaw: tago sa leaderboards ug dili maka-post sa store.
- Ban: dili maka-login. Ang solves ug listings matago.

Ang scam nga napamatud-an o pagpameligro sa minor kay diretso ban. Ang mga ban mo-apply sa account ug sa Google/Facebook IDs nga naka-link niini.
**Appeal**
- Usa ka appeal kada action, gikan sa banner nga makita sa user. Laing moderator (o ikaw) ang mo-desisyon sulod sa 7 ka adlaw; ang desisyon final.


## Anti-cheat
Dili gyud mapamatud-an ang practice times, busa ang tumong kay himoong lisod ug dayag ang pag-cheat: ranked ra ang solve kung naggamit og scramble nga gihatag sa server, ug ang top ranks kinahanglan og video.
**Signed scrambles**
- Ang logged-in nga timer mo-kuha og 25 ka scrambles kada event gikan sa `scramble_pool` daan, aron mogana gihapon bisan offline.
- Ang matag scramble adunay token: HMAC sa (scramble id, user id, issued_at). Usa ra ka gamit.
- Inig sync, ang server mo-check: sakto ang token, iya sa user, wala pa magamit, ug ang oras tali sa `issued_at` ug sync dili mubo sa solve time.
- Kung pasar, `ranked = true`. Ang solves nga gikan sa lokal nga cubing.js scramble (walay account, o naubos ang pool) mo-count sa stats pero dili sa ranks.
- Swap-in point: ang `scramble-pool` job mogamit og `ScrambleProvider` interface; ang cubing.js ang una, ug ang TNoodle Rust port mahimong ilisan niini kung mopasar na.

**Auto-flags (mosulod sa mod queue, dili mo-ban sa iyang kaugalingon)**
- Solve nga mas paspas sa WCA world record sa event.
- Bag-ong PB nga mas paspas og 30% o labaw sa daan nga PB (kung naa nay 50 ka solves sa event).
- Ao5 nga mas paspas og 20% kaysa sa official WCA average sa member.
- 5 ka sunod-sunod nga solves nga parehas og oras hangtod sa centisecond.
- Mas daghan sa 1 ka solve sa 5 segundos, o solves nga mas paspas sa oras tali sa ilang pag-submit.
- Manual edits sa oras sa ranked solve: mahimong unranked dayon.

**Uban pa**
- Labels: “Practice (unofficial)” sa tanan nga site boards; ang “Official WCA” lahi.
- Rate limits: 1 ka solve kada segundo sa sync, 600 kada oras.
- Ang server ang mo-compute sa PBs ug averages; ang numero gikan sa browser dili tuohan.


## Store
Ang store kay bulletin board: makita ang listing sa site, ug ang buyer ug seller mag-istorya sa Messenger o magkita; walay bayad nga moagi sa site.
**Pag-post (18+ ra)**
- `/store/new`: event, brand, model, condition (new, like new, used + pila ka bulan), presyo sa PHP, lugar (PSGC), 1 hangtod 4 ka real photos, Messenger link.
- Pag-uyon sa store rules (ma-save sa `consents`) ug Turnstile.
- Ang unang 3 ka listings sa bag-ong seller moagi una sa mod queue; human niana, diretso na publish.
- Mo-expire human sa 30 ka adlaw; ma-renew sa `/store/mine`. Ang seller mo-mark og “Sold”.

**Ratings**
- Ang seller mo-mark og “Sold to” usa ka SlowCubers user; ang buyer mo-confirm. Human ra sa duha ka confirm makahatag og 1 hangtod 5 ka stars ug mubo nga comment.
- Ang profile mopakita sa average ug ihap sa ratings, ug “Personal” o “Shop” nga label (shop kung labaw sa 10 ka listings sa 30 ka adlaw o kung negosyo).

**Kaluwasan (makita sa matag listing)**
- Magkita sa public nga lugar; kung minor ang buyer, kuyog og ginikanan.
- Ayaw pagbayad daan sa dili kaila; mas maayo cash sa meet-up o COD.
- Report para sa scam, fake item o dili maayong pamatasan. Ang 2 ka napamatud-an nga scam reports = ban.

**Legal nga konteksto**
Ang listings-only nga site mas haum sa “other digital platforms” sa [Internet Transactions Act (RA 11967)](https://lawphil.net/statutes/repacts/ra2023/ra_11967_2023.html) Section 22 kaysa sa e-marketplace: ilhon ang commercial ug private sellers, ipakita ang product info ug contact sa seller, ug adunay paagi sa reklamo. Ang Section 27 mohimo sa platform nga responsable kung dili niya tangtangon ang delikado nga items human ma-notify. Akong pagbasa kini sa balaod, dili legal advice.

## Privacy (RA 10173), minors ug security
Daghang members mga estudyante, busa gamay ra ang data nga kolektahon, ang school opt-in, ug ang minors display name ra ang makita sa publiko.
**Data nga kolektahon ug ngano**
| Data | Ngano | Makita sa publiko? |
|---|---|---|
| Ngalan ug email gikan sa Google/Facebook | Login ug account recovery | Dili |
| Handle ug display name | Profile ug ranks | Oo |
| Age bracket (13–17 o 18+) | Minor protections ug store | Dili; ang “18+” para sa store ra |
| Lugar (PSGC) | Regional ranks | City o province ra |
| School (optional) | School ranks | Kung opt-in ra |
| Solves ug PBs | Timer ug ranks | Ranked PBs ra; ang session solves pribado |
| WCA ID | Verified badge ug official PBs | Oo, gawas kung gitago |
| IP address (hashed) ug user agent | Security ug abuse | Dili; 90 ka adlaw ra |

**Minors (13–17)**
- Display name ra sa publiko (walay tinuod nga ngalan), walay store posting, ug ang school makita ra kung i-on nila uban ang “Nahibal-an kini sa akong ginikanan” nga checkbox.
- Ang kid-friendly nga privacy notice (`/privacy/kids`) sumala sa [NPC Child-Oriented Transparency guidelines](https://privacy.gov.ph/wp-content/uploads/2024/12/FAQs-Advisory-on-Guidelines-on-Child-Oriented-Transparency.pdf). Ang NPC nag-ingon nga ang self-declaration ra sa edad mahimong kulang para sa high-risk processing, busa ang Child Privacy Impact Assessment buhaton una sa public launch.
- Walay ads, walay tracking scripts, walay direct messages sa site.

**Rights sa member**
- **Access ug portability:** `/me/data` → download sa tanan (JSON ug CSV sa solves).
- **Correction:** tanang profile fields ma-edit.
- **Erasure:** tan-awa ang “Pag-delete sa account” sa Login section.

**Obligasyon**
- **DPO:** ikaw sa sinugdanan; ang contact naa sa `/privacy` ([IRR RA 10173](https://privacy.gov.ph/wp-content/uploads/2023/06/IRR_RA-10173-as-amended.pdf) Sec. 26).
- **Breach:** i-notify ang NPC ug ang apektadong members sulod sa 72 ka oras (Sec. 38); kung bata, ang ginikanan usab.
- **NPC registration:** kinahanglan kung 1,000 o labaw ang tawo nga adunay sensitive personal information sa system (Sec. 46). Ang age ug education kay sensitive (Sec. 3(t)), busa ihapon ang members nga adunay school o minor bracket ug i-register kung moabot na sa 800.
- **Privacy Impact Assessment:** una sa public launch; i-review matag tuig.

**Security**
- HTTPS ra (Cloudflare), HSTS, Content-Security-Policy nga walay inline scripts gawas sa SvelteKit nonce, ug SvelteKit CSRF check.
- Secrets sa `.env.production` nga dili ma-commit; lahi ang secrets sa dev, staging ug prod.
- Admin ug mod routes moagi sa server-side role check; ang fresh login kinahanglan sa sensitibo nga lakang.
- Photos: i-strip ang EXIF (GPS) sa browser ug sa server una i-save.
- Rate limits sa auth, sync, report ug listing routes; Turnstile sa forms.
- Daily backup (restic), ug restore test kada Sabado sumala sa server-ops plano.


## Test plan
Walay phase nga mahuman hangtod mopasar ang tanang tests niini, ug ang tests modagan sa server pinaagi sa safe-build aron dili mo-OOM.
| Level | Tool | Unsa ang i-test | Target |
|---|---|---|---|
| Unit | Vitest | Averages (Ao5, Ao12, Ao100, mo3), penalties, inspection timing (+2 sa 15.00–16.99 s, DNF sa 17.00 s), PB detection, auto-flag rules, scramble token, PSGC lookup, Zod schemas | 90% coverage sa `src/lib/core` |
| Component | Vitest + Testing Library | Timer states, keyboard ug touch, solve list, filters, forms | Tanang states sa timer drawing |
| Integration | Vitest + PGlite (Postgres sa memory) | Drizzle queries, migrations, rank views, sync dedupe, delete cascade, WCA import gikan sa gamay nga fixture | Tanang routes sa `/api` |
| End-to-end | Playwright: Chromium desktop, Pixel 7 ug iPhone 14 emulation | Ang acceptance criteria sa matag page; login pinaagi sa test provider nga naka-on sa test env ra | Tanang 20 ka routes |
| Accessibility | @axe-core/playwright + keyboard-only nga Playwright runs | Walay serious o critical violations sa light ug dark | 0 violations |
| Visual | Playwright screenshots | Timer, ranks, store sa light ug dark, 360 px ug 1280 px | Gi-review sa kada kausaban |
| Load | k6 batok sa staging | 50 ka users nga dungan: timer sync, leaderboards, store | p95 ubos sa 500 ms; RSS ubos sa 200 MB sulod sa 256M cap |
| Security | npm audit, ZAP baseline scan, manual nga check sa roles | Auth bypass, IDOR sa solves ug listings, rate limits | Walay high findings |
| Manual | Imong phone ug 2 ka budget Android phones | Timer accuracy batok sa stopwatch, touch delay, offline ug sync | Kalainan ubos sa 0.02 s |

**Test data**
- Seed script (`pnpm seed`): 200 ka fake users (lain-laing lugar, minors ug adults), 50,000 ka solves, 30 ka schools, 40 ka listings, ug reports sa matag status. Fake ang tanan; walay tinuod nga ngalan.
- WCA fixture: gamay nga TSV nga adunay 20 ka PH persons, gikuha gikan sa tinuod nga export format, para sa import tests.
- Lahi nga databases: dev (lokal PGlite), staging (ikaduha nga Supabase free project), prod.

**Kanus-a modagan**
- Kada commit: lint, typecheck, unit, component.
- Kada merge sa main: integration, end-to-end, accessibility.
- Una sa matag gate: load, security, visual, manual sa phones.


## Build phases
Magsunod-sunod ang phases, ug ang matag usa mahuman lang kung mopasar ang tests niini sa Test plan.
| Phase | Unsa ang mahuman | Mahuman kung |
|---|---|---|
| P0 Pundasyon | Supabase prod ug staging, Drizzle migrations, Better Auth nga Google ug FB sa dev, design tokens, layout, CI | Makalogin sa dev; lint, typecheck ug unit tests mopasar |
| P1 Timer | Timer states, inspection, sessions, IndexedDB, Ao5, Ao12 ug PB, offline | Timer e2e ug accessibility tests mopasar; kalainan ubos sa 0.02 s sa phone |
| P2 Accounts | Profiles, sync, privacy ug terms pages, data export, delete account, FB deletion callback | Ma-sync ang solves; ang delete motangtang sa tanang data sa test user |
| P3 WCA | WCA claim, conflicts, unlink, opisyal nga PH ranks, wca-import job | Claim ug unlink e2e mopasar; husto ang import sa fixture |
| P4 Leaderboards | Signed scrambles, ranks by country, region, city ug school, auto-flags, video proof, mod queue | Ang solve nga walay signed scramble dili mosulod sa ranks; k6 p95 ubos sa 500 ms |
| Gate 1: private beta | FB group mods ug 20 hangtod 30 ka cubers mogamit | Walay bukas nga critical bug; kampante ang mods sa queue |
| P5 Store | Listings, 18+ check, seller ratings, report button | Store e2e mopasar; ang reports moabot sa mod queue |
| P6 Community | Weekly post job, share cards, launch checklist | Ang weekly post draft mogawas matag Lunes |
| Gate 2: public launch | Child PIA, privacy review, FB Live, Google brand verification, WCA email | Nahuman ang tanang lista sa Kinahanglan gikan nimo |


## Kinahanglan gikan nimo
Kini ra ang dili nako mahimo para nimo, kay ikaw ang tag-iya sa mga account ug ikaw ang mopirma o mo-agree sa terms.
**Una sa P0 (aron makasugod ang login sa dev)**
- Supabase: himo og duha ka free projects (prod ug staging), dayon ihatag ang connection strings pinaagi sa `.env` sa server, dili sa chat.
- Google Cloud: himo og project, OAuth consent screen (External), ug OAuth client nga Web nga adunay redirect `https://cubers.jimcan.net/api/auth/callback/google`.
- Meta for Developers: himo og app nga adunay Facebook Login use case, redirect `https://cubers.jimcan.net/api/auth/callback/facebook`, ug public_profile ug email ra.
- Cloudflare: idugang ang `cubers` subdomain sa tunnel padulong sa port 3007 kung wala pa.

**Una sa P3 (WCA)**
- Gamit ang imong WCA account, i-register ang OAuth app sa worldcubeassociation.org/oauth/applications/new nga adunay scope `public` ug redirect `https://cubers.jimcan.net/api/auth/callback/wca`.
- Mo-email sa software@worldcubeassociation.org ug dataprotection@worldcubeassociation.org bahin sa site (ako ang mo-draft).

**Una sa private beta**
- Pili og 2 hangtod 3 ka moderators gikan sa FB group, ug himo ang FB group kung wala pa.
- Kumpirmaha nga ikaw ang Data Protection Officer (DPO) ug ang contact email nga ipakita sa privacy page.
- Cloudflare Turnstile: himo og site key para sa cubers.jimcan.net.

**Una sa public launch**
- Google Search Console: i-verify ang jimcan.net, dayon i-submit ang brand verification sa consent screen.
- Meta: ibutang ang privacy URL, data deletion callback, app icon ug category, dayon i-switch sa Live.
- Basaha ug aprobahi ang privacy notice, terms, store rules ug ang Child PIA nga ako ang mo-draft.

**Karon**
- Ang imong yes nga sugdan na ang build base niini nga plano.


## Sources
Gibasa karong 2026-12-17.
- Supabase pricing (free tier limits): https://supabase.com/pricing
- Better Auth, users ug accounts (linking, unlinking, delete): https://www.better-auth.com/docs/concepts/users-accounts
- Better Auth, OAuth: https://www.better-auth.com/docs/concepts/oauth
- WCA v0 API (OAuth ug /me): https://docs.worldcubeassociation.org/knowledge_base/v0_api.html
- WCA results export ug attribution: https://www.worldcubeassociation.org/export/results
- WCA export metadata endpoint: https://www.worldcubeassociation.org/api/v0/export/public
- WCA Regulations (A3 inspection, A4 penalties): https://www.worldcubeassociation.org/regulations
- Meta, data deletion callback: https://developers.facebook.com/docs/development/create-an-app/app-dashboard/data-deletion-callback
- Meta, permissions ug App Review: https://developers.facebook.com/docs/permissions
- Meta, Facebook Login use case: https://developers.facebook.com/docs/facebook-login
- Google, brand verification: https://support.google.com/cloud/answer/15549049
- NPC, RA 10173 IRR: https://privacy.gov.ph/implementing-rules-regulations-data-privacy-act-2012/
- NPC, child-oriented transparency guidelines: https://privacy.gov.ph/
- RA 11967 (Internet Transactions Act): https://lawphil.net/statutes/repacts/ra2023/ra_11967_2023.html
- cubing.js (MPL-2.0): https://github.com/cubing/cubing.js

