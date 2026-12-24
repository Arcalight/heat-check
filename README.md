# Heat Check

Fast 1v1 street basketball for phone browsers, with power-ups. Play the computer, or send a friend a link and play phone to phone.

**Play:** https://arcalight.github.io/heat-check/

## How to play

| | Phone | Keyboard |
|---|---|---|
| Move | Drag on the left side | Arrows or WASD |
| Turbo | Drag further | Shift |
| Shoot / jump | Big button, let go at the top of the jump | Space |
| Dunk | Shoot while running at the hoop with turbo | Shift + Space |
| Spin / steal | Purple button | J |
| Shove | Steal with turbo | Shift + J |

Hit three in a row and you catch fire until you miss or 20 seconds pass.

**Design shoes & ball** on the menu makes your own sneakers and basketball. Your character wears them, and the ball turns into yours whenever you have it, on your friend's phone too.

## Working on it

```sh
npm install
npm run dev      # also reachable from a phone on the same wifi
npm test
npm run build
```

- `src/sim/`: the rules. A deterministic simulation with plain JSON state, no graphics and no browser code. It already handles 3v3, which the menus do not offer yet.
- `src/view/`: everything you see. It only reads simulation state, so the art style can be replaced without touching the rules.
- `src/net/room.ts`: online play. The host's phone runs the match and streams it to the guest's. The public [PeerJS](https://peerjs.com) server introduces the two phones.
- `src/gear.ts`: shoe and ball designs, as a few small numbers. `src/designer.ts` is the screen that edits them, `src/view/paint.ts` and `src/view/shoe.ts` draw them.
- `src/profile.ts`: nickname, record and designs, kept on the player's own phone.

Every push to `main` is tested and published to GitHub Pages.
