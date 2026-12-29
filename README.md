# SKIBIDINKS Pickleball

A React app for running continuous doubles play: players are grouped by skill level,
courts fill automatically, and every result feeds a live leaderboard.

## Getting started

Requires Node 22 or newer (Cloudflare's tools need it). The easiest way to get it for just
this project is [fnm](https://github.com/Schniz/fnm), which reads `.node-version`:

```bash
brew install fnm && fnm install 22
echo 'eval "$(fnm env --use-on-cd --version-file-strategy=recursive --shell zsh)"' >> ~/.zshrc
# then open a new terminal in this folder: node -v → v22
```

```bash
npm install
echo "ORGANIZER_PIN=pick-a-local-passcode" > .dev.vars   # local organizer passcode
npm run dev     # app + live server (Worker and Durable Object) locally
npm test        # run unit tests
npm run build   # production build
```

## Events

The app runs any number of events, one live at a time. Each event has its own players,
courts, leaderboard and match history.

- **Landing page:** everyone starts here. While an event is live it's featured at the top
  (with **Watch live** and **Register**); with nothing live, that section is hidden and the
  **Rankings** lead the page. **Rankings** show everyone's records added up across events,
  for **All time** (the default), **Monthly** (the last 30 days) or **Weekly** (the last 7
  days): the top three on a podium (ties share a medal) that stays in view, then the rest
  of the top 15 in their own scrolling list.
  They're ranked by win %, and players need half the games of the most active player (at
  least 3) to rank above the rest. Below come events **Open for registration**, then
  **Past events**: cards showing each event's top three players. Tap a card to open the event's full screen; **← All events** (or the
  browser's Back) returns. Each event has its own link (`#/event/<id>`). Admins also see
  drafts and **+ New event** here.

- **Create:** as admin, press **+ New event** and enter the name, location, date and time,
  capacity (the most players who can take part) and number of courts (2 by default; add or
  remove courts later from the Courts panel). Optionally add a **description** (up to 2,000
  characters), a **fee** in pesos (blank is free) and **how to pay** (e.g. a GCash number).
  Choose how players are **ranked** (see Leaderboard below). It starts as a **draft** that
  only admins can see.
- **Open for registration:** press **Open registration** on a draft to publish it before
  the day. Everyone sees it in the **Open for registration** carousel on the landing page
  (soonest first, with date, open spots and a **Register** button) and can sign up while
  there are slots. Any number of events can be open at once. **Close registration** takes
  it back to a draft, keeping sign-ups.
- **Event details:** opening an event that's open for registration shows visitors its
  details page: the description, fee and how to pay, open spots with a **Register** button,
  and **Who's going**, each tagged Member or Guest. Admins see the same details above the
  event's controls.
- **Start:** press **Start event** when you're ready (from a draft or an event open for
  registration); everyone can then watch it live. The
  date is for information: starting early just asks you to confirm. Only one event can be
  live, so starting another offers to end the current one.
- **Back to registration:** started by mistake? **Back to registration** returns a live
  event to Open for registration. Matches in play are called off (no result; their players
  go back to the front of Up Next), courts wait for **Start matches** again, and results
  recorded so far are kept. People can keep signing up.
- **Start matches:** a new event's courts stay empty until the admin presses **Start
  matches** in the Courts panel, so everyone can register (and sign-ups can still be
  deleted) first. From then on, courts fill automatically from Up Next.
- **Register:** while an event is open for registration or live and has open slots,
  visitors can sign up (from the carousel, the live card, or the event's page)
  with their nickname. After a couple of letters, matching people on the members and
  guests list are offered ("Are you Ana Reyes?"); **Yes, that's me** registers them.
  Typing a listed nickname in full (any capitalisation) works too. Either way they join
  with their saved skill level, and become active again if they were inactive. A new nickname is asked for a gender and skill level (Intermediate by
  default), then registers and joins the list as a **guest**. The list of registrations
  tags each person **Member** or **Guest**. The admin can tap a player's level to change it.
- **Add Player** (admins) works the same way: matching people are offered as you type, and
  a new nickname needs a gender and skill level and joins the list as a guest.
- **Deleting a sign-up:** the popup lists who's registered. Visitors can only delete their
  own registration, from the device they registered on, as long as they haven't played yet
  and aren't on court. The server checks a private key it gave that device when it
  registered (kept apart from the shared event data, so nobody else ever sees it). Admins
  tap the player count (**👥 9/16 Registrations**) in the event's details bar for the list, and can delete anyone
  (e.g. someone who backed out); their spot opens up again. Deleting someone on a court
  calls off that court's match with no result: the other players go back to the front
  of Up Next and the court calls up a new matchup (the confirmation says so). Unlike
  **Remove**, which keeps a player's record with an Out badge, deleting leaves no trace.
- **Waitlist:** once an event is full, visitors can still sign up: they're told first that
  they'll join the **waitlist** (with their place, e.g. #3), and the button reads **Join
  waitlist**. Waitlisted players don't count towards capacity and aren't matched. Everyone
  sees the waitlist in sign-up order (earliest first, with times) under the registrations
  and on the event's details page. In **Registrations**, organizers move a waiting player
  to the waitlist (**Waitlist**) or someone from the waitlist into the event (**Register**;
  needs a free spot: delete or move someone out, or raise capacity, first). Nobody is moved
  in automatically. Cards show "Full · 3 on waitlist".
- **Capacity:** once an event is full, registration and Add Player close. Removed players
  free a spot; players on hold still count.
- **End:** **End event** moves it to **Past events** on the landing page, where everyone can
  still see the results; nothing can be changed. Matches still on court are cancelled (no
  result is recorded; their players go back to Up Next), and the Courts panel is grayed
  out and marked **Closed**. Its top three are saved with it for the card. An ended event
  never goes live again.
- **Past event results:** opening an ended event leads with its results: a confetti
  burst, the top three places on a podium (tied players share one: "Ana & Ben") (the champion crowned, with a glowing gold ring and
  medals), then 4th–10th highlighted as the **Top 10**, and everyone below in a scrollable
  **Everyone else** list, each with their record, win rate and points. Past event cards'
  **Match Results** button opens it. **⬇ Download** (for everyone) saves the podium and Top 10
  as a picture (PNG) that looks just like the screen, with the club's name at the bottom,
  ready to share in a group chat. The picture always uses the desktop layout, even when
  saved from a phone. Players who
  didn't play are listed underneath. Courts, Up Next, On Hold and Match History are folded
  into **Match details** below (open while the event is reopened for edits).
- **Reopen for edits:** on an ended event, **Reopen for edits** lets admins correct it while
  it stays under Past events: fix match results (✎ in Match History), change players'
  levels, and delete registrations. Nothing else can change (no matches, players or
  courts). The top three on its card update as you go. **Done editing** locks it again.
- **Edit details** works at any stage.
- **The event's details bar** keeps only the next step in view: **Open registration** and
  **Start event** on a draft, **Start event** when open, **End event** when live, and
  **Reopen for edits** / **Done editing** when ended. Everything else is under **Manage**
  (a drop-down, or a sheet from the bottom on phones): **Edit details**, **Sub-organizer**,
  **Close registration** and **Back to registration**, each with a short note on what it
  does. A **🔑 Sub-organizer on** chip shows when the event has a sub-organizer passcode.

The event that existed before this feature appears under Past events as "Open Play".

## Dark and light mode

The app always starts in dark mode, whatever the device's setting. The sun / moon button
at the top of every page switches to light mode and back; the choice is remembered on that
device.

## Organizer menu

Signed-in admins get a round **menu** button (☰) at the top right of every page, including
the pinned bar on an event's screen. It opens a drawer (a bottom sheet on phones) with:

- **Dashboard** (`#/dashboard`): where admins land after signing in (see below).
- **Members** (`#/members`): the members and guests roster (see below).
- **Open Plays** (`#/open-plays`): the live event, drafts, past events and **+ New event**.
- **Super Settings** (`#/super-settings`): every event in one list (search, and filter by
  Live, Open, Drafts or Past). Open an event to see its numbers and match history and
  correct any result with ✎, even on a past event (its podium updates). **Delete event**
  is only here, after a yes / no confirmation; it removes the event, its players,
  results and match history for good.
- **Settings** (`#/settings`): empty for now.
- **Log out**, which returns to the visitors' landing page.

Visitors who open an admin page's link are sent to the landing page.

## Dashboard

How open plays are going, worked out on the server from every event that has been played
(live or ended; drafts and events open for registration don't count yet). Pick **30 days**,
**3 months** or **All time** at the top; the choice is remembered on that device. The
organizer and owner see it; sub-organizers and visitors can't.

- **Overview:** events held, matches played, players (each person once), average players
  per event, average match length and new guests, each with the change from the period
  before (e.g. "▲ +20% vs previous 30 days").
- **Attendance:** a column per event, members and guests stacked. Hover or focus a
  column for the numbers, tap it to open the event, or **Show as table**.
- **Overall rankings:** everyone's records added up across the period's events: events,
  games, W–L, win % and point difference. Ranked by win %; players need half the games
  of the most active player (at least 3) to rank above the rest (tagged "<N games").
  Tap a column to sort; the top 20 show, with **Show all**.
- **Player activity:** **Regulars** (most events), **Guests who come often** (3+ events,
  worth inviting to be members), active members who **haven't played in 30+ days** (or
  never), and **New faces** (first event in the period; not shown for All time).
- **Collections:** each ended event's fee × the players who came, with a total. It's what
  to expect: the app doesn't track who actually paid.

Players are matched across events by their Members & Guests link, or by nickname for
older events. The numbers refresh when events change (one ends, a result is corrected).

## Members

**Members** in the admin menu keeps the roster used for overall rankings later. It has two
lists, **Members** and **Guests**. Each person has a nickname (the one they register
with), a gender (Male, Female or Other) and a skill level.

- **+ Add member** / **+ Add guest** opens a short form. The same nickname can't be listed
  twice.
- **Edit** changes someone's details; **Make member** / **Make guest** moves them between the
  lists.
- The switch marks someone **active** or **inactive**. Inactive people are kept, with their
  details, under the **Inactive** filter and can be switched back at any time.
- **Delete** (guests only) removes a guest for good, after a yes / no confirmation. Their results in events stay but are no longer linked to anyone; if they
  register again they join as a new guest. Members can't be deleted: mark them inactive.
- Search filters both lists by nickname.
- Each person shows their **games played** and **events** across every event (hover for
  their W–L and when they last played), or "No games yet". The lists are sorted by **Most
  games** by default (switch to **A–Z**), and guests who've come to 3+ events are tagged
  **Regular**: the ones to consider making members. The totals come from the server when
  the page opens, and again when events or the roster change.
- Each list scrolls inside its own card once it gets long.

The roster is saved on the server under its own key (`members`). Only signed-in admins
ever receive it: visitors never see the list, genders or skill levels. Players who register
and players added with **Add Player** are linked to their person on the list (`memberId`),
ready for overall rankings; players in events from before aren't. While typing, visitors are
offered matching nicknames (with Member or Guest) only, never genders or skill levels.

## Live event and organizer passcode

One shared event is stored on Cloudflare in a Durable Object. Every visitor sees changes
as they happen. Visitors see the event read-only. Tap **Organizer** and enter the passcode
to get the controls; **Lock** hides them again.

The passcode is the `ORGANIZER_PIN` secret. In the Cloudflare dashboard, open
Workers & Pages → `skbdnks-exclusive` → Settings → Variables and Secrets, and add
`ORGANIZER_PIN` as a **Secret**. Until it's set, nobody can edit. After 5 wrong
passcodes in a minute, sign-ins are refused for a minute.

To change how often each matchmaking rule is used, add a **Text** variable `MATCH_WEIGHTS`
in the same place, e.g. `80,10,10` (games played, win record, fresh opponents). It's
optional: without it, or if it can't be read, the app uses 80/10/10. Saving it in the
dashboard applies it to the next matchup; no code change or push is needed.

Pushing to `main` deploys automatically through Workers Builds.

## Owner's list

The app's owner has their own passcode, the `OWNER_PIN` secret (added the same way as
`ORGANIZER_PIN`; locally, add `OWNER_PIN=…` to `.dev.vars`). Signing in with it gives every
organizer control, plus a gold **★ My list** button floating on any event that isn't over.
Only the owner sees it; organizers and visitors never do, and the list is never sent to
them.

**My list** is the owner's private list of people from Members & Guests. Tick several
(or **Select all**) and press **Register** to put them all in the event at once, in list
order. Like every new player they start **On Hold**; if there aren't enough spots, the
rest join the waitlist (the dialog says how many first). People already in the event are
greyed out as **Already in**. **Edit list** adds people (search by nickname) or removes
them with ✕; the list is saved on the server and stays until the owner changes it.
Deleting a guest from Members & Guests also takes them off the list. Without `OWNER_PIN`
there's no owner login.

## Sub-organizers

The organizer or owner can let someone else run one event. On the event's page, open **Manage** and choose
**Sub-organizer**, type a passcode (at least 4 characters) and save it. The button gets a
dot once a passcode is set, and the dialog shows it so it can be shared, changed or
removed. It can't be the organizer's or owner's passcode, or another event's.

The sub-organizer signs in with **Admin** like any organizer, using that passcode. They're
taken straight to their event and see no other events. There they can do what an organizer
does to run it: add players, manage registrations and the queue, run courts, record
results, open or close registration, and start the event. They can't end or reset the
event, edit its details, create or delete events, or open Members and the other
organizer pages; their menu only has Log out. They get the Members & Guests list so adding
players works as usual.

The passcode stops working when the event ends (or is deleted), and anyone signed in with
it is signed out and told why. Changing or removing the passcode signs them out too.
Passcodes are kept on the server and only sent to the organizer and owner.

## Another club

Another organizer can run their own site with the same features, for their own players,
from this same code. Every push to `main` updates both sites; nothing else is shared.

- **Separate everything:** their site runs in **their own free Cloudflare account**, so it
  has its own storage (events, members, passcodes), its own free daily limits, and its own
  `ORGANIZER_PIN` / `OWNER_PIN`. It can't read, overwrite or slow down this site.
- **Their own branding:** the club's name, the word after it, the logo and an optional
  accent colour are build settings (see `src/club.js`). This site's values live in `.env`;
  with nothing set, a site is SKIBIDINKS.

Setting one up (the other organizer, in their Cloudflare dashboard):

1. Create a free Cloudflare account.
2. Get access to this repo on GitHub (as a collaborator, or fork it).
3. Add the club's logo to the repo as `public/clubs/<club>.png` (square, with the
   artwork filling most of it: it's shown in a circle). SlowFloks's is already there:
   `public/clubs/slowfloks.png`.
4. **Workers & Pages → Create → Import a repository**, pick the repo, and keep the build
   command `npm run build` and deploy command `npx wrangler deploy`. Name the Worker
   `slowfloks-pickleball` (the name under `env.slowfloks` in `wrangler.jsonc`; a new
   club gets its own entry there, copied from that one).
5. Under the Worker's **Settings → Build → Variables**, add the build variables:
   - `CLOUDFLARE_ENV` = `slowfloks`, which picks that Worker's settings in
     `wrangler.jsonc`
   - `VITE_CLUB_NAME` = `SlowFloks`
   - `VITE_CLUB_SPORT` = `Pickleball`
   - `VITE_CLUB_LOGO` = `/clubs/slowfloks.png`
   - `VITE_CLUB_ACCENT` (optional), e.g. `#2563eb`; text on it turns dark or white,
     whichever reads better. SlowFloks leaves it out: its lime matches the app's.
6. Under **Settings → Variables and Secrets**, add the secrets `ORGANIZER_PIN` and
   `OWNER_PIN` (their own passcodes).
7. Deploy. The site is at `slowfloks-pickleball.<their-subdomain>.workers.dev`; a custom
   domain can be added under **Settings → Domains & Routes**.

To try a club's look locally:
`VITE_CLUB_NAME=SlowFloks VITE_CLUB_LOGO=/clubs/slowfloks.png npm run dev`.

## How it works

- **New players start On Hold:** everyone who registers, is added with **Add Player**, comes
  back after being removed, or is moved in from the waitlist starts in **On Hold**, not the
  queue. The organizer taps **Back in** when they arrive (or **All back in** for everyone at
  once); Up Next shows how many are on hold, with a shortcut down to the list.
- **Auto queue:** players in the queue are matched by skill level. Whenever a court
  is open and at least four players are waiting, the court calls up the next matchup as
  **Next up**. Press **Start Match** once those players are on court.
- **Strictly fair rotation:** the waiting player with the fewest turns always plays next
  (longest wait breaks ties), and nobody is ever skipped for someone who has had more turns.
  Turns across all players stay within one of each other.
- **No special treatment for latecomers:** a player who arrives mid-event starts level with
  the players waiting (counted as having the fewest turns in the queue) and joins the back of
  the line. They play their fair share from then on, with no catch-up games. Turns are only
  used for the rotation; GP and every other stat show real games.
- **Varied matchups:** among players on the same number of turns, each new matchup rolls for one
  of three rules (80/10/10 by default):
  - **Games played:** closest skill level, then people they've met least.
  - **Win record:** closest win/loss record (new players count as 50%). Tagged "Matched by
    win record" on the court.
  - **Fresh opponents:** the players who have played with or against each other least.
    Tagged "Fresh opponents".
- **Balanced teams:** the four players are split into the most even teams (by skill level,
  or by win record for that rule), then the split with the fewest repeat partners, so
  teammates rotate.
- **Change matchup:** on any called-up or in-play court, pick different players or teams from that court
  and the queue. Anyone bumped goes to the front of the queue so they keep their turn.
- **Results:** enter both team scores and press **Record Result**. Players' wins, losses and
  points are updated, they're cleared from the court and rejoin the back of the queue, and
  the court calls up the next matchup.
- **Auto-start:** the **Auto-start** switch in the Courts panel (admins) starts each court's
  next match as soon as its result is recorded, so nobody has to press Start Match. The
  match timer runs from the moment the result was saved. Matchups called up any other way
  (a new court, or players arriving at an open court) still wait for **Start Match**.
  Viewers see "⚡ Auto-start on" while it's on. When a match starts this way, its court
  glows and shows a **3, 2, 1, Play!** countdown with the new matchup (phones also buzz
  briefly), so the next players are called without anyone missing it.
- **Coming up:** the top of Up Next forecasts the likely next match (if too few are waiting,
  it assumes courts finish in the order they started). It's a forecast only: matchups are still decided when a
  court opens, from everyone waiting then, which keeps partners and opponents varied.
- **Match history:** every finished match is listed at the bottom, newest first. Admins can
  fix a wrongly entered result with the ✎ button on a match: the old score comes off the
  four players' wins, losses and points, the new one goes on, and the leaderboard follows.
  Corrected matches are tagged **Edited** (hover to see the first score). Ended events
  can't be changed; reopen one first. Signed in as the owner, the history also says who
  changed what: **Matchup changed · Sub-organizer** on a match whose players were picked by
  hand, and **Score edited · Organizer** on a corrected one. Tap a badge to see what changed:
  each matchup change with the players before and after (who went out and who came in),
  and each score correction with the score before and after, with who did it and when.
  The server records who it was from how they signed in. Matchup changes from before this was added weren't kept, and
  older score corrections show "unknown".
- **Leaderboard:** each event has a **Ranking** rule, set when creating it and changeable
  anytime with Edit details (an ended event's podium re-ranks straight away):
  - **Win %** (default): players with the **minimum games** rank above those with fewer
    (tagged "<7 games"); then by win %, point differential (points scored minus points
    allowed) and points scored. The minimum is **Auto** by default: 2 fewer than the most
    games anyone has played, never under 3, updating as games are played (e.g. once someone
    has played 9, it's 7). The organizer can set a number instead.
  - **Most wins:** total wins, then win %, point differential and points scored. No
    minimum.
  - Events from before this setting existed rank by Win % with a fixed minimum of 3, so
    their results don't change unless edited.

  There are always three medals (1st, 2nd, 3rd): players equal on all of
  those are in a true tie and share a medal, shown on the podium as "Ana & Ben", and the
  next group takes the next medal. Below the podium, true ties are listed by name.
- **Hide Team-ups:** once anyone has played as a Team-up pair, organizers get a **Hide
  Team-ups** switch on the Leaderboard (and above the podium of an ended event). Turned on,
  everyone who played at least one match teamed up is left out of the rankings: they're
  listed greyed out under **Not ranked: Team-up**, and everyone else moves up, including on
  the past-event card's podium. It can be switched back and forth at any time, even after
  the event has ended. Viewers see a "Team-ups not ranked" chip while it's on.
- **Saved progress:** the event is saved on the server, so a refresh or a new visitor
  sees it as it is. **Reset Event** clears everything for everyone.

- **Hold:** taking a break? **Hold** moves a waiting player back to the **On Hold** list at the
  bottom of the page (searchable by name). They keep all their records but aren't matched. **Back in** returns them
  to the end of the queue, level with the players waiting (like a latecomer, so no catch-up
  games for the matches they missed).

- **Team-up:** two players can lock in as partners for the rest of the session, e.g. to
  practise with their tournament partner. Hold both, then press **🤝 Team up** in the On Hold
  panel and pick them. They join the end of Up Next together and always play on the same
  side (this overrides partner rotation), while each keeps their own record. A 🤝 chip in
  Up Next and On Hold shows who's partnered with whom, and courts and Match History tag the pair "Team-up".
  Holding either partner holds both; **Back in** returns both, and **Cancel team-up** (while
  on hold) splits them. Removing a partner ends the Team-up; the other stays in Up Next.
  Change matchup can't split a pair. A pair waits a match rather than be split when only one
  spot is left.
- **Remove:** takes a waiting player out of the event for good, after a confirmation. Their
  record stays on the leaderboard with a red **Out** badge. Adding or registering them
  again brings back that same record (matched by their place on the members and guests
  list, or by name for players not on it) and drops the badge; they rejoin the end of Up
  Next with no catch-up games; held players show an orange
  **On Hold** badge. The header's player count only includes players still taking part.
- **Colour cues:** Hold is orange, Remove red and Back in green; on the leaderboard, wins are
  green and losses red.

- **Court names:** **+ Add Court** asks for the court's number or name first (it starts
  with the next free number). A number shows as "Court 7", anything else as typed ("Center
  Court"); names must be different. The ✎ beside a court's name renames it at any time,
  even mid-match. Match History keeps the name a court had when each match was played.
- **Stop match:** an admin can call off a match in play with **Stop match** (after a
  confirmation). No result is recorded and the clock resets; the court goes back to
  **Next up** with the same players, ready to change the matchup, remove the court (its
  players go to the front of Up Next) or start again.

Players can only be removed or held while they are waiting in the queue. Courts can be removed unless a match is in play; a called-up matchup
goes back to the front of the queue.

## Project structure

```
src/
  constants/skillLevels.js       Skill levels and match size
  utils/matchmaking.js           Fair, varied match selection and team balancing (tested)
  utils/random.js                Seeded random numbers for matchmaking
  utils/results.js               Score validation (tested)
  utils/leaderboard.js           Ranking and stats helpers (tested)
  state/tournamentReducer.js     All state changes, including auto-queueing (tested)
  state/useLiveTournament.js     Live connection to the server, organizer sign-in
  components/Landing.jsx         The landing page: live event, rankings and past-event podiums (tested)
  components/AdminMenu.jsx       The organizer's hamburger menu (tested)
  components/AdminPage.jsx       Admin page layout; Dashboard and Settings are placeholders
  components/MembersPage.jsx     The members and guests roster (tested)
  components/TournamentView.jsx  The event screen; read-only for viewers (tested)
  components/                    Other UI components
  App.jsx                        Connects the live event to the view
  App.css                        Theme tokens and styles (dark by default; light via the toggle)
worker/
  index.js                       Cloudflare Worker: routes /api/live, serves the app
  TournamentRoom.js              Durable Object holding the shared event
  protocol.js                    Message handling and passcode checks (tested)
  members.js                     Roster rules: adding, editing, guest/member, active (tested)
wrangler.jsonc                   Cloudflare config
```

The server runs the same `tournamentReducer` as the app, so the rules live in one place.

To change the skill levels, edit `SKILL_LEVELS` in `src/constants/skillLevels.js`
and add a matching `.badge-<level>` style in `src/App.css`.
