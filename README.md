# Brewed to Perfection: A Sleepy Owl Barista's First Latte Art

[![make.fun bounty](https://img.shields.io/badge/make.fun-bounty-2e8b84)](https://make.fun/bounty/u-anhtan7d123-brewed-to-perfection-a-sleepy-owl-ce6116db)
[![Node 22](https://img.shields.io/badge/node-22%20stdlib%20only-339933)](https://nodejs.org)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

A tiny sleepy owl barista in a teal cafe apron, one eye half-shut and feathers ruffled, pours steamed milk into a big coral mug — revealing a hilariously crooked heart (one huge lobe, one tiny lobe, hooked tail). Morning cafe, Zzz drifting, croissant and coffee beans on the counter.

Fully procedural illustration: `main.ts` (Node 22, standard library only, no
network, deterministic) renders the scene with signed-distance shapes, soft
shading and its own PNG encoder (`node:zlib` + CRC32), writing a 1024x1024
PNG to `/output/entry.png`.

Run it:

```sh
node main.ts
```
