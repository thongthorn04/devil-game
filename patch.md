# Patch 2026-12-19

Branch: `feature/patch-20261219` (from `main`, base commit `c69d0b0`)

## Changes

### 1. Home menu before the games
The page used to open directly on a game (Soul Link). It now opens on a menu with two choices:

- **Play online**: opens the create/join room panel. The menu stays visible behind the panel, and the game screen is only shown after a room has been created or joined. Closing the panel without a room returns to the menu.
- **Play offline**: opens the game screen (play against the computer, or take turns on the same device).

Details:

- A new **Menu** button in the game header returns to the menu. If the player is in an online room, a confirmation is shown and the player leaves the room first.
- Invite links (`/?r=CODE`) and a page refresh while in a room skip the menu and go straight to the room.
- The menu is responsive: two columns on desktop, one column on narrow screens.

### 2. Side panel layout for Soul Link on wide landscape screens
On screens at least 1000 px wide in landscape orientation, the Soul Link view is now two columns: the board and controls on the left, and the **Rules**, **Settings** and **Log** panels on the right (sticky while scrolling). On portrait or narrow screens the layout is unchanged (panels below the board).

### 3. Configurable minimum link length (Soul Link)
The rule "every link must span at least N cells" (previously fixed at 6, counting both letters) is now adjustable, from 2 to 30. The default stays 6.

- **Offline:** new field "Min cells per link" in the Settings panel. Applied on the next New game. The rules text and the computer player follow the chosen value.
- **Online:** new room option "Min cells per link" (host only, in the lobby). The server validates the value (2 to 30; out-of-range values are rejected) and enforces it when checking the verifier's paths.

## 4. Settings panel and menu buttons

- The Soul Link settings panel is now a responsive grid (`.set`) and the side column is wider (up to 420 px), so labels no longer overlap.
- The two home menu buttons (Online, Offline) are stacked vertically at full width.

## 5. Poker Memory: layout and target score

- On wide landscape screens the hand reference is on the left, the game in the middle, and Rules and Settings on the right (`.pk-info`). Narrow and portrait screens stay stacked.
- New win rule: the match is won by reaching a target score (1-20, default 5).
- Online: new room option `target`, validated by the server. When a player reaches the target the match ends, the winner(s) are shown, and no further round is dealt (the host can still return to the lobby).
- Offline: you now play against 1-5 bots (easy or hard). Each round win is 1 point. The Settings panel has target score, number of bots and bot level. The match restarts with "New match" after someone reaches the target.
- At the end of each round a popup shows the round winner and every player's five-card hand (plus the best possible hand), and the match winner when the target is reached. Offline it has a Deal again / New match button.

## 6. Wall game: theme and layout

- The board, controls and text now use the same dark theme as the other games (the white paper look is gone). Player colors are slightly brighter for contrast.
- On wide landscape screens the rules are shown in a panel on the right of the board. Narrow screens stay stacked.

## 7. Hit & Stay: card counter and layout

- New left panel with the full 35-card deck (1-7 and the black -1 cards). Tap a card to cross it out when it has appeared; tap again to undo. It shows the cards remaining and their average, and resets every round. Marks are local to your browser and work online and offline.
- On wide landscape screens the rules are in a panel on the right. Narrow screens stay stacked (table, deck, rules).

- Settings (offline panel, and online room options validated by the server): number of computers (1-4, offline only), starting chips (5-200, default 30), minimum and maximum limit number (4-20, default 8 and 13), starting ante (1-10, default 1) and how often the ante increases (every N rounds, 0 = never, default 4). Defaults match the previous fixed values. Changing an offline setting starts a new match.
- Also: show or hide the card counter panel, and auto-cross the cards visible on the table (your own cards and everyone's open cards). Online these are room options, so all players share the same rule, plus a per-turn time limit option (10-120 s, default 30). Auto-crossed cards count once even if you also tap the same value by hand.

## 8. Version and patch note

- The home menu has a Patch note button (top right) that opens a list of changes per version, and shows the version at the bottom. This release is V1.4.2 (V1.4.1 plus a complete English layer: with English selected, the home menu, Wall Game, Hit & Stay, the online room panel, server error messages and the patch notes are translated by a phrase table at the end of public/index.html (Soul Link and Poker Memory keep their own dictionaries); to add or change an English phrase edit that table; V1.4.1 was V1.4.0 plus a fix for a dark strip at the bottom of the page in light themes: the theme is now set on the html element as well as the body; V1.4.0 was V1.3.1 with the theme list replaced by six custom palettes supplied by the user: Rose, Midnight, Berry, Sky, Earth and Sand, plus the original Dark; a previously stored theme name that no longer exists falls back to Dark; V1.3.1 was V1.3.0 with the theme and card skin merged into one choice: seven themes (Dark, Light, Ocean, Forest, Sunset, Neon, Royal) each define the page colours, the card faces and backs, and the Soul Link and Wall boards, and the separate card skin picker is gone; V1.3.0 was V1.2.0 plus a Settings menu, opened with the gear button on the home menu and in the game header, that holds the language choice (moved out of the header), five colour themes (Dark, Light, Ocean, Forest, Sunset) applied to every page and game, and the card skin picker; choices are stored in localStorage; V1.2.0 was V1.1.3 plus card skins: a skin picker in the header offers Classic, Neon, Paper, Mono and Royal for Poker Memory and Hit & Stay cards, stored in the browser's localStorage; V1.1.3 was V1.1.0 plus three fixes: offline clocks of Soul Link and Poker Memory run only while that game is on screen (they freeze on the home menu and while another game tab is open, and the first game no longer starts counting behind the menu on page load); offline game clocks are paused while the home menu is shown, and the Hit & Stay table reserves space when a hand grows to a second row of cards); the state before these changes is V1.0.0. To release a new version, update `APP_VERSION` and the `NOTES` list at the end of `public/index.html`, and `version` in `package.json`.

## Files changed

- `adapters/link.js`: new room option `minPath` (min 2, max 30, default 6). The game engine already supported it.
- `games/hit.js`, `adapters/hit.js`: new options `chips`, `limitMin`, `limitMax`, `ante`, `anteEvery`, `turn`, `counter`, `auto` (the engine is also embedded in `public/index.html` for offline play, so both copies were changed).
- `games/poker.js`, `adapters/poker.js`: `target` option, `matchOver` and `matchWinners` in the view, no auto-deal after the match is over.
- `test/e2e.test.js`: new target-score tests.
- `public/index.html`: menu styles, menu markup (`#homeMenu`), the Menu button (`#homeBtn`), a small script at the end of the file, and the two-column layout (`.sl-main` / `.sl-side` wrappers plus a media query). 

## Known limitations

- Online room timers are controlled by the server and cannot be paused from the client.
- Menu text is Thai only, matching the rest of the app.
- Two-column layouts apply to Soul Link and Poker Memory only.
- The number of offline bots is fixed when a match starts; the other Poker settings apply on the next deal.

## Testing

- `npm test` (WebSocket tests for all four games): all passed.
- Manual browser check with Playwright: menu on load, online/offline buttons, closing the panel, creating a room, leaving a room from the Menu button, invite link and refresh skipping the menu.
