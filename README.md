# prismarine-viewer

Web based viewer for servers and bots

[![NPM version](https://img.shields.io/npm/v/prismarine-viewer.svg)](http://npmjs.com/package/prismarine-viewer)
[![Build Status](https://img.shields.io/github/actions/workflow/status/PrismarineJS/prismarine-viewer/ci.yml.svg?label=CI&logo=github&logoColor=lightgrey)](https://github.com/PrismarineJS/prismarine-viewer/actions?query=workflow%3A%22CI%22)
[![Discord](https://img.shields.io/badge/chat-on%20discord-brightgreen.svg)](https://discord.gg/GsEFRM8)
[![Gitter](https://img.shields.io/badge/chat-on%20gitter-brightgreen.svg)](https://gitter.im/PrismarineJS/general)
[![Irc](https://img.shields.io/badge/chat-on%20irc-brightgreen.svg)](https://irc.gitter.im/)
[![Issue Hunt](https://github.com/BoostIO/issuehunt-materials/blob/master/v1/issuehunt-shield-v1.svg)](https://issuehunt.io/r/PrismarineJS/prismarine-viewer)

[![Try it on gitpod](https://img.shields.io/badge/try-on%20gitpod-brightgreen.svg)](https://gitpod.io/#https://github.com/PrismarineJS/prismarine-viewer)

[<img src="https://prismarinejs.github.io/prismarine-viewer/test_1.18.1.png" alt="viewer" width="300">](https://prismarinejs.github.io/prismarine-viewer/)

Supports versions 1.8.8, 1.9.4, 1.10.2, 1.11.2, 1.12.2, 1.13.2, 1.14.4, 1.15.2, 1.16.1, 1.16.4, 1.17.1, 1.18.1, 1.19, 1.20.1, 1.21.1, 1.21.4, 26.1 and 26.4. Other versions of the same major (e.g. 1.21.8) render with the textures and models of the closest supported one.

## Install

```bash
npm install prismarine-viewer
```

## Multiplexor 26.4 fork

Install the fork using its commit tarball. It includes the browser entry point and meshing worker. During npm postinstall, Node builds the atlas and resolves block models for each supported version. The 17 earlier versions use the published `minecraft-assets@1.19.0` package. Version 26.4 uses the official release client with SHA-1 `4c2bf9e253762186ec9d85a4583ace96caa2a82e`. Servers on 26.4.1 use the same files, because its client ships identical assets. The installer checks the digest on every read. It stores downloaded bytes under `prismarine-viewer/` in the npm cache, then falls back to the XDG or home cache when npm supplies no cache directory. For offline setup, set `PRISMARINE_VIEWER_CLIENT_JAR` to a local copy of that release. If your installer disables lifecycle scripts, run `node node_modules/prismarine-viewer/viewer/installAssets.js` after installation. Use Node 22 or newer.

Serve `public/` through `setupRoutes(app, prefix)` from `prismarine-viewer/lib/common`. The browser requests its assets from this directory. Vanilla player skin requests use the same server's texture proxy. Rebuild the browser code with `npm run bundle`. To validate a generated installation, run `node viewer/verifyAssets.js` from the package directory. An optional argument names Mojang's generated reports directory and checks every numeric block state, its properties, and item and entity IDs.

The versioned texture directory contains the release textures, item definitions, blockstates, baked layers, and coverage by registry ID. The installer derives special block and entity meshes from model builders in the verified client. Banners use the block dye and ordered pattern layers. Pots read their four sherds. Statues select their oxidation texture and pose. Head blocks, moving pistons, conduits, portals and gateways use dedicated renderers. The report retains element-free block IDs, including air, invisible utilities and fluids. The installer writes file sizes in `public/26.4-files.json` for detecting incomplete installations.

The 26.4 item renderer interprets the release's model conditions, range and display selections, layered textures, tints and special meshes. Session data drives held and dropped items, item frames and item displays. A missing custom player skin falls back to a default skin. Entity coverage includes display entities, paintings, minecarts, moving blocks, lightning and area-effect clouds.

The viewer still renders chests and shulker boxes closed, omits sign text, and uses default poses for many mobs. Item-frame maps lack their live map pixels. Styled text displays use a canvas font. Cloud particles and lightning are approximations of the client effects. Resource-pack overrides require the corresponding custom assets. Entity and block ID coverage measures the presence of visuals, independently of those differences.

The 26.4 biome palette samples the release grass and foliage colormaps using each biome's temperature and downfall, including explicit biome overrides and the dark forest modifier. The swamp uses one of its two vanilla grass colors. The viewer lights terrain with directional lighting and local ambient occlusion.

## Example

```js
const mineflayer = require('mineflayer')
const mineflayerViewer = require('prismarine-viewer').mineflayer

const bot = mineflayer.createBot({
  username: 'Bot'
})

bot.once('spawn', () => {
  mineflayerViewer(bot, { port: 3000 }) // Start the viewing server on port 3000

  // Draw the path followed by the bot
  const path = [bot.entity.position.clone()]
  bot.on('move', () => {
    if (path[path.length - 1].distanceTo(bot.entity.position) > 1) {
      path.push(bot.entity.position.clone())
      bot.viewer.drawLine('path', path)
    }
  })
})
```

More examples:

* First person bot [example](https://github.com/PrismarineJS/prismarine-viewer/blob/master/examples/firstperson_bot.js)
* Record view as video file [example](https://github.com/PrismarineJS/prismarine-viewer/blob/master/examples/headless.js)
* Streaming video to a python script [example](https://github.com/PrismarineJS/prismarine-viewer/tree/master/examples/python)
* Visualize a world, without a bot [example](https://github.com/PrismarineJS/prismarine-viewer/blob/master/examples/standalone.js)
* Visualize the world coming from a proxy [example](https://github.com/PrismarineJS/prismarine-viewer/blob/master/examples/proxy.js)
* Click to move [example](https://github.com/PrismarineJS/prismarine-viewer/blob/master/examples/clickmove.js)
* Use the core api for viewing worlds [example](https://github.com/PrismarineJS/prismarine-viewer/blob/master/examples/core)
* Create an electron app with viewer [example](https://github.com/PrismarineJS/prismarine-viewer/blob/master/examples/electron)
* Create a fully front end viewer with an in memory world [example](https://github.com/PrismarineJS/prismarine-viewer/blob/master/examples/standalone)
* A minecraft web client example, using mineflayer and a websocket proxy [example](https://github.com/PrismarineJS/prismarine-viewer/blob/master/examples/web_client)
* Export parts of worlds as screenshot or 3d models [example](https://github.com/PrismarineJS/prismarine-viewer/blob/master/examples/exporter)

## Projects using prismarine-viewer

* [prismarine-web-client](https://gitlab.com/PrismarineJS/prismarine-web-client) A minecraft client in your browser


## API

### prismarine-viewer

#### viewer

The core rendering library. It provides Viewer and WorldView which together make it possible to render a minecraft world.
Check its [API](viewer/README.md)

#### mineflayer

Serve a webserver allowing to visualize the bot surrounding, in first or third person. Comes with drawing functionnalities.

```js
const { mineflayer } = require('prismarine-viewer')
```

Options:
* `viewDistance` view radius, in chunks, default: `6`
* `firstPerson` is the view first person ? default: `false`
* `port` the port for the webserver, default: `3000`

Players are rendered with their skin, wide or slim, and cape when the server sends skin data (online-mode servers).

[example](https://github.com/PrismarineJS/prismarine-viewer/blob/master/examples/bot.js)

#### standalone

Serve a webserver allowing to visualize a world.

```js
const { standalone } = require('prismarine-viewer')
```

Options:
* `version` the version to use, default: `1.13.2`
* `generator` a world generator function, default: `(x, y, z) => 0`
* `center` a vec3 to center the view on, default: `new Vec3(0, 0, 0)`
* `viewDistance` view radius, in chunks, default: `6`
* `port` the port for the webserver, default: `3000`

[example](https://github.com/PrismarineJS/prismarine-viewer/blob/master/examples/standalone.js)

#### headless

Render the bot view and stream it to a file or over TCP.

```js
const { headless } = require('prismarine-viewer')
```

Options:
* `viewDistance` view radius, in chunks, default: `6`
* `output` the output file or a `host:port` address to stream to, default: `output.mp4`
* `frames` number of frames to record, `-1` for infinite, default: `200`
* `width` the width of a frame, default: `512`
* `height` the height of a frame, default: `512`

[example](https://github.com/PrismarineJS/prismarine-viewer/blob/master/examples/headless.js)

### Drawing (mineflayer mode)

All drawing function have a unique id that can be used to replace or erase the primitive.

#### bot.viewer.drawLine (id, points, color=0xff0000)

Draw a line passing through all the `points`.

#### bot.viewer.erase (id)

Remove the primitive with the given id from the display.

#### bot.viewer.close ()

Stop the server and disconnect users.

## Tests

`npm run jestTest -- -t "1.9.4"`

The listener-free 26.4 regression suites run against the generated public files. Run `node test/assetsVersion264.js`, `node test/specialBlocks.js`, `node test/entityEvents264.js` and `node --test test/dynamicItems264.js` after installation. To check the 32 entity models and two effects in WebGL, install the development dependencies, set `CHROME_PATH` to a Chromium executable and run `node test/renderEntities264.js`. The browser test intercepts its asset requests and reads them from disk.
