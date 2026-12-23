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

- The home menu has a Patch note button (top right) that opens a list of changes per version, and shows the version at the bottom. This release is V1.5.0 (V1.4.0 plus a new 2-player game, working title Gradient (Thai name: ไล่สี), playable online and offline against a bot: each player puts coins 0-9 into 7 shaded cups (right cup not lower than left, total at most 30), then players take turns picking a cup and revealing it, the opponent seeing only the cup's colour; 7 rounds decide a game and the first to win 2 games wins the match; V1.4.0 was V1.3.0 plus a Christmas theme (green, red and cream) with background effects per theme (Christmas falling snow, Sky drifting clouds, Earth falling leaves, Sand blowing sand), a View board button in the Soul Link game-over popup, blinking of the player whose turn it is, and a wider Patch note window, and new Wall Game rules (two piece types: the square moves up/down/left/right 1-2 cells and the circle moves 1 cell straight then may turn 1 cell or stop; a per-turn time limit that is adjustable and defaults to 90 seconds, after which a wall is built at random from one of the player's pieces; the game ends only when every piece is separated from every other piece); V1.3.0 was V1.2.0 plus a turn banner for turn-based games (Soul Link, Wall Game, Hit & Stay) that shows a pulsing "Your turn" bar and a frame around the play area, and a blinking Patch note button with a red dot while the current version has not been opened; V1.2.0 was V1.1.0 plus the fixes of V1.1.1 and V1.1.2, and everything added after them: a Settings menu (gear button on the home menu and in the game header) holding the language choice and the theme; seven themes (the original Dark, Rose, Midnight, Berry, Sky, Earth, Sand) that colour the page, the cards and the Soul Link and Wall boards; a complete English layer for the home menu, Wall Game, Hit & Stay, the online room panel, server error messages and the patch notes, driven by a phrase table at the end of `public/index.html` (Soul Link and Poker Memory keep their own dictionaries); and a clock fix so offline Soul Link and Poker clocks only run while their own game is on screen); the state before these changes is V1.0.0. To release a new version, update `APP_VERSION` and the `NOTES` list at the end of `public/index.html`, and `version` in `package.json`.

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
