# Changelog

## v0.8.0 (2027-01-02)

[Full changelog](https://github.com/forinda/formercial/compare/v0.7.0...v0.8.0)

### 🚀 Features

- **voice:** an aligner says when each word of a recording was spoken [`f0620a8`](https://github.com/forinda/formercial/commit/f0620a808481f49d06daa0ee2aba1c6606bff8f9)
- **captions:** a recording's words follow its speech, not a flat estimate [`02534c5`](https://github.com/forinda/formercial/commit/02534c5e659983ebf6de7d34896a88c9ddd11028)
- **audio:** the editor block ticks as it types [#94](https://github.com/forinda/formercial/pull/94) [`1f86e33`](https://github.com/forinda/formercial/commit/1f86e33c6a1ede14fea8e432b497383aeb12af7e)
- **3d:** things can fall on each other, simulated once [#133](https://github.com/forinda/formercial/pull/133) [`704d51f`](https://github.com/forinda/formercial/commit/704d51f78893b8e8bf814958e60805bb2048ff51)
- **captions:** a recording's captions light word by word too [#144](https://github.com/forinda/formercial/pull/144) [`52de0ed`](https://github.com/forinda/formercial/commit/52de0edfffe9e71adf069e929b971d39c9ed9ade)
- **audio:** every cut gets its own sound, with no project edits [#141](https://github.com/forinda/formercial/pull/141) [`e3c28ab`](https://github.com/forinda/formercial/commit/e3c28ab069b49b000851baf6af4ad9e430b3006b)
- **plugins:** every extension point declares the API it was built for [#159](https://github.com/forinda/formercial/pull/159) [`9e70d6d`](https://github.com/forinda/formercial/commit/9e70d6da4061d60e96139b59db8d11b451904199)
- **editor:** a generated form says what zod already told it [#156](https://github.com/forinda/formercial/pull/156) [`d8bc8fe`](https://github.com/forinda/formercial/commit/d8bc8fee077a44feb6452963ee2b8c441729571e)
- **cli:** reserve the name on npm, so trusted publishing can be set up [`ed6464a`](https://github.com/forinda/formercial/commit/ed6464a4f017d98419700ee7959396843754cece)
- **cli:** a doctor command, and publishing to npm [`dba1d07`](https://github.com/forinda/formercial/commit/dba1d070bf05ad73f49ff06beb5dc65d0ce133f4)
- **release:** build the package that gets published [`9a976ae`](https://github.com/forinda/formercial/commit/9a976aed70fa0cca1725d8522b1193fc91763673)
- **cli:** a formercial bin that does not need kick [`fee708b`](https://github.com/forinda/formercial/commit/fee708b304e645f0543cd9321652dc9f64de58cf)
- **settings:** read the settings without the framework [`a00b402`](https://github.com/forinda/formercial/commit/a00b4023e59c4d8d476b967b46be8bb11aff5ef7)
- **storage:** a workspace on the filesystem alone [`617c354`](https://github.com/forinda/formercial/commit/617c354ca218f527588adc0223c7fad6715f9bb2)
- **render:** serve the render page without the app behind it [`3a074f6`](https://github.com/forinda/formercial/commit/3a074f698d7843b5bfade02fe6fc7220aefea5a4)
- **stage:** particles, worked out from a seed and the time [`631ba4c`](https://github.com/forinda/formercial/commit/631ba4c0b9cda15163d9650a744818cb8515ed9e)
- **theme:** named looks, so a palette is one decision instead of eight [`d7b053a`](https://github.com/forinda/formercial/commit/d7b053abef92332e5b72f34e20cff417951f0197)
- **stage:** an actor kind declares what it costs to draw [`81363db`](https://github.com/forinda/formercial/commit/81363dbdbf7c5b32fa2b7af0d89df17fabcda107)
- **mcp:** say what this build can do, not what some build could [`b2d06ed`](https://github.com/forinda/formercial/commit/b2d06eddc19d102ac9a350960e2adffbab688cf0)
- **trust:** say which code is being trusted, and what changed [`00f9ef6`](https://github.com/forinda/formercial/commit/00f9ef6e207a5971326c0175ac900bb843e439d7)
- **mcp:** change one scene, or one block, instead of the whole project [`a8e34e1`](https://github.com/forinda/formercial/commit/a8e34e128ac69ec81ad18872d00d542e098daa8f)
- **mcp:** draw one moment, so an agent can see what it wrote [`47b0fbe`](https://github.com/forinda/formercial/commit/47b0fbea0d12258247f2fd6d5f894c533666f0a7)
- **mcp:** ask what a scene may hold, one type at a time [`e61f7b9`](https://github.com/forinda/formercial/commit/e61f7b94bb7dc6c6b1adfccef18b0d9e3544e740)
- **mcp:** check a project, and ask how long it is, without rendering it [`7c5cce2`](https://github.com/forinda/formercial/commit/7c5cce2600e2254bb49cc0f04fcaa2f79ea5707d)
- **sound:** music as cues, not one track all the way through [`5bd06ac`](https://github.com/forinda/formercial/commit/5bd06ac3d196346b221e9785e11f57d080b54c47)
- **sound:** place a sound where the thing making it is [`2c0e4f1`](https://github.com/forinda/formercial/commit/2c0e4f19eab2165a1c1c591955b02a335c0b613c)
- **project:** scenes and blocks that belong to one format [`19f37d4`](https://github.com/forinda/formercial/commit/19f37d43ee521895c0fd69d06ae587d67298ca5f)
- **stage3d:** measures, angles, axes and the graph beside the motion [`c21c4c3`](https://github.com/forinda/formercial/commit/c21c4c38a89b5a4fe4fae726c65eface1c377f00)
- **blocks:** two files side by side on a wide frame [`dc0fe3a`](https://github.com/forinda/formercial/commit/dc0fe3aa329714afcdff7c20a6494fdd1706ef99)
- **stage3d:** vectors and trails [`e68230e`](https://github.com/forinda/formercial/commit/e68230e4a636a61626653672cc3143d0789dad16)
- **stage3d:** logos with thickness [`b87114c`](https://github.com/forinda/formercial/commit/b87114cf87f5fa7c221c2463b387f93605ea0af7)
- **stage3d:** a graph that lays itself out [`84b2a6b`](https://github.com/forinda/formercial/commit/84b2a6b846db4e2c664027fd7b67c5fb2751f8a4)
- **stage3d:** the race, and the full easing vocabulary in 3D [`4ee9e28`](https://github.com/forinda/formercial/commit/4ee9e283be52eab793338a9a2a27af3e0e001e5e)
- **stage3d:** flow along a path [`7708cdd`](https://github.com/forinda/formercial/commit/7708cdd64d166026332544de93e0307e0c7710c8)
- **stage3d:** post-processing behind world.post [`0569f1c`](https://github.com/forinda/formercial/commit/0569f1c6c46eccffcba0ae9ee043b7dd364a28f3)
- **stage3d:** parent, stretch, tilt and look [`55c1d91`](https://github.com/forinda/formercial/commit/55c1d915bbfc9df917c96431e5fd2d51a8c105c7)
- **stage3d:** glass, velvet and brushed metal, and models in the project's colours [`86257ea`](https://github.com/forinda/formercial/commit/86257eacaf2f5dc52a2f55d1a9ad04242492a4a2)
- **stage3d:** light every mode with an environment, and take an HDRI [`f646d3e`](https://github.com/forinda/formercial/commit/f646d3e45f2d1859951c262a1e276d35dfcbcbb7)
- **stage3d:** read the models exporters actually produce [`aec3847`](https://github.com/forinda/formercial/commit/aec384734a22476e1675546a9108c6d1b1a3c936)
- **audio:** a sound can sit where the thing is on screen [`d275f83`](https://github.com/forinda/formercial/commit/d275f8362582222185310a9a80579d4c2afc0ac2)
- **audio:** a scene can carry sounds at its own times [`a928ea5`](https://github.com/forinda/formercial/commit/a928ea53cf014c2b27212a67efca6c57dd274e41)
- **editor:** say when word captions meet a recorded scene [`72599fe`](https://github.com/forinda/formercial/commit/72599fe85fbd03ec75dab13aa175ea49f6d8a3d8)
- **voice:** bring every clip to one level before the mix [`8a070e0`](https://github.com/forinda/formercial/commit/8a070e0c94d9cfa8c5f128ef11e5e08e7c555da7)
- **voice:** leave a recording's dead air out of its scene [`95c5d38`](https://github.com/forinda/formercial/commit/95c5d389758bc8254bd6bcaaa5c1c7171e25615e)
- **stage3d:** a camera can continue from where the last one stopped [`0802feb`](https://github.com/forinda/formercial/commit/0802feba98b3dd3e38d95d434c7941ebe9fdb6ff)
- **engine:** a silent hold at each end, held by the engine [`d0abadd`](https://github.com/forinda/formercial/commit/d0abadd9d2b9c3ed46bd751bb029ce37fa35a5b1)
- **player:** masks and filters on a transition Look, and a flip that stays lit [`885ab0d`](https://github.com/forinda/formercial/commit/885ab0ded1a06447051913a46791cae2f12738bb)
- **render:** a sub-frame shutter, so fast motion blurs instead of strobing [`d49ce4d`](https://github.com/forinda/formercial/commit/d49ce4de98e5506c7baa07de20569216ae7a765a)
- **player:** blocks can leave, not just arrive [`7356fc1`](https://github.com/forinda/formercial/commit/7356fc1188a56ea230e8e6acf7a41e9944f099cd)
- **player:** give the eight still block types a reason to keep moving [`4020f4a`](https://github.com/forinda/formercial/commit/4020f4a48d0b22e113979c750c4114fe1c36a570)
- **icons:** serve search thumbnails from this app, not from Iconify [`972d8d2`](https://github.com/forinda/formercial/commit/972d8d2a9f3e16e4015a16c913d1aa33e25bbdbb)
- **security:** say what a project's own code may reach [`2c7bed1`](https://github.com/forinda/formercial/commit/2c7bed1c86d7721ca1a755eeceb0cc982338f4d6)
- **editor:** let a plugin block be chosen, and say what trust covers [`6ba32b7`](https://github.com/forinda/formercial/commit/6ba32b791135b7bd6d0dae1cdf8374301d6e9f4f)
- **player:** let a project bring a block of its own [`2ad78b2`](https://github.com/forinda/formercial/commit/2ad78b2bf6d6015ee9c89182802301d555af9679)
- **editor:** give a plugin's block a form from its schema [`7973c73`](https://github.com/forinda/formercial/commit/7973c7389cbd30ec6a6e2b39dfdd8ddb4236670b)
- **render:** say which plugin API a driver or voice was built for [`98021ef`](https://github.com/forinda/formercial/commit/98021efa5eec62d83ded474c7f88b35c417312a7)
- **fonts:** let a plugin bring a font, through the same hoist [`19b8ac6`](https://github.com/forinda/formercial/commit/19b8ac69fc451d969afc096a89fb4bc16fe2f332)
- **presets:** give starting points a registry [`37a914d`](https://github.com/forinda/formercial/commit/37a914db6be2fce956636ba26dd0c64dbe113e93)
- **project:** read a first-party name written with its scope [`8c67002`](https://github.com/forinda/formercial/commit/8c670025b09eab03f8758ccfeaf26a4addab61c3)
- **core:** require a scope on anything a plugin registers [`fea3736`](https://github.com/forinda/formercial/commit/fea37365a9177fc5b9fa222146fcb709f3b3e840)
- **project:** compose the block union from the registry [`dd3f12b`](https://github.com/forinda/formercial/commit/dd3f12baf68f34d52564eb488f5f11de6c6ec7ed)
- **player:** make the block registry the only way in [`2254553`](https://github.com/forinda/formercial/commit/225455321c22e3f91582aa9dffb3aab1d2efd551)
- **player:** let a block say how it looks in one shape of frame [`adce062`](https://github.com/forinda/formercial/commit/adce062629148719de003f8bcd95ed09bcbb1e17)
- **player:** move the editor, array, stack and run CSS onto their blocks [`f8f3416`](https://github.com/forinda/formercial/commit/f8f3416793b8766423f121d5b679df66e452a237)
- **player:** let a block carry its own CSS [`9cfafe3`](https://github.com/forinda/formercial/commit/9cfafe3e8a1e1e25f4a81b339c07a3b200b6d9b7)
- **player:** give blocks a registry and defineBlock() [`00f9def`](https://github.com/forinda/formercial/commit/00f9def2d92331ca0a87b20798a162b4f7845c99)
- **stage3d:** put 3D actors in a registry [`e5b83df`](https://github.com/forinda/formercial/commit/e5b83dfe0172c7d071699587998e9bff7dc0137c)
- **player:** let a config register a transition [`7d6521e`](https://github.com/forinda/formercial/commit/7d6521ead9ed861c6011536f9cfcdf51c02f5adb)

### 🐛 Bug Fixes

- let model textures load, and survive a segment that runs out of GPU [`961a962`](https://github.com/forinda/formercial/commit/961a962a3aa6e3bb135b4f5a053bddc6cd281398)
- **voice:** a new take is measured again, whatever its size [`eb33256`](https://github.com/forinda/formercial/commit/eb332568b103fdc7144d92a879b7ed786610dad9)
- **captions:** a word at the very start of a clip can still be seen [`69f3b56`](https://github.com/forinda/formercial/commit/69f3b56f242e20d6c18cdedc308c3a59189a46d2)
- **voice:** words the recogniser missed are spread over the audio, not onto a point [`364b2c7`](https://github.com/forinda/formercial/commit/364b2c7f253e285dd9306526dd992a8013438d02)
- **voice:** align a recording before the page that draws it is served [`f081e1a`](https://github.com/forinda/formercial/commit/f081e1a56012b1134187cafec296fef130084f4a)
- **captions:** a word stops being lit when the speaker stops [`8fb9ab7`](https://github.com/forinda/formercial/commit/8fb9ab7ab0452f90f58e1bb1636347f04738a9df)
- **voice:** the project folder cannot hijack the aligner's interpreter [`8040359`](https://github.com/forinda/formercial/commit/80403593c34fcec738e4a97e7289686954161afb)
- **audio:** charge the budget what the synthesis actually costs [`a02d02f`](https://github.com/forinda/formercial/commit/a02d02f1bb8437ec556ed713e7248dade526ae30)
- **audio:** the keys were an interval early, and outlived the block [`67fe3b2`](https://github.com/forinda/formercial/commit/67fe3b2fdf6ea0734be2e8130a1d81857d8c6f2b)
- **audio:** bound the typing synthesis, not just its length [`592bf9a`](https://github.com/forinda/formercial/commit/592bf9a9380dd7245c4c5529f2918ddf4ec2d6f1)
- **bake:** seven ways a bake could be wrong or skipped [`f01f956`](https://github.com/forinda/formercial/commit/f01f956ef6e805fd482110fea32b977c2135926f)
- **bake:** a scene id that would escape the project folder is refused [`ffcf591`](https://github.com/forinda/formercial/commit/ffcf5919506d8107f6a0c0f6ca23652dc175ed92)
- **audio:** a generated sound can no longer land on an authored one [`33f731a`](https://github.com/forinda/formercial/commit/33f731ac00aa3332d25ae53994a458c6cabda2d9)
- **deps:** declare node-forge, so the signer's advisories can be closed [`cabdacb`](https://github.com/forinda/formercial/commit/cabdacb26c0e127bcb10e32ae5497c89d9fd8620)
- **ci:** an npm that can use a trusted publisher, and a dry-run that cannot lie [`0dd7cbd`](https://github.com/forinda/formercial/commit/0dd7cbdb68da04b2071df9f1e750cffa8b214ec4)
- **cli:** ask npm whether the name is taken, not the registry anonymously [`e4ffe08`](https://github.com/forinda/formercial/commit/e4ffe08b6e726920a7a42de30f199f03f663626c)
- **ci:** pin the Chromium installer, which runs where the tarball is built [`2fb333b`](https://github.com/forinda/formercial/commit/2fb333be51ba986e32064c856ff593d0c27a6ed4)
- **ci:** publish a file path, not something npm could resolve [`305d6da`](https://github.com/forinda/formercial/commit/305d6daf89dd0a7dbc2e37c53f1de5fd255b2aa9)
- **ci:** keep the npm token out of the job that runs other people's code [`083d5af`](https://github.com/forinda/formercial/commit/083d5af3a9de2e97be7b899e4134e00ffbf92099)
- **test:** read an import, not the word "from" inside a string [`6ca4797`](https://github.com/forinda/formercial/commit/6ca47979724d98e6528e065e0486164e0d3bb55e)
- **render:** local-only, a policy, and real paths on the render server [`d766e68`](https://github.com/forinda/formercial/commit/d766e68ed6eebdbd68511bc23b0c65cb71e6bdf9)
- **trust:** the list must cover, and describe, the code being trusted [`7425369`](https://github.com/forinda/formercial/commit/742536991f1052742f38689c5b30775298bbd4e6)
- **stage3d:** charge the measures what they cost, and count the samples [`2ce8896`](https://github.com/forinda/formercial/commit/2ce8896fb1a41c07b4c8de23a210124dfa5df3c3)
- **stage3d:** charge a logo what the extruder really builds [`7fd0249`](https://github.com/forinda/formercial/commit/7fd0249f7da1cb21e45e13ab169003d0c0121006)
- **stage3d:** check a logo the way the loader reads it, and charge what it costs [`271d266`](https://github.com/forinda/formercial/commit/271d2668d383627ba66d0cc3a79d522938edbad6)
- **stage3d:** cap what a logo file may cost [`77fa297`](https://github.com/forinda/formercial/commit/77fa297da61462b6cdc5061bc9b900de7d5946e8)
- **stage3d:** make compressed models and physical surfaces actually work [`534d856`](https://github.com/forinda/formercial/commit/534d856a862d729d8c4c34ba265c2d1fb5311bc7)
- **render:** give each delivered frame its own captures [`d5d98ef`](https://github.com/forinda/formercial/commit/d5d98ef6b48c42a782fd70ba1564ae047b521423)
- **audio:** one gain per clip, a pan that is continuous, and playback that follows the trim [`dadb8a8`](https://github.com/forinda/formercial/commit/dadb8a8443fb1b98da223c21c38a7a6a367af730)
- **player:** exits that hold the purity contract, and scrolls that do not jump [`ba7ce5f`](https://github.com/forinda/formercial/commit/ba7ce5fc6ac02cbd045562ca0351691c845d6feb)
- **project:** keep stored projects readable, and offer "continue" where it works [`29b98b9`](https://github.com/forinda/formercial/commit/29b98b981c15b45561cf047fb931df32548c1c4c)
- **stage3d:** keep the full-bleed canvas full, and tidy the shared renderer [`e0ac966`](https://github.com/forinda/formercial/commit/e0ac966fba7f63e56d54b5ec4de4b1346d705104)
- **project:** pin a sound's path like every other path a project carries [`380b129`](https://github.com/forinda/formercial/commit/380b12975ac5d7a8e8f984b287ccf17923714c0e)
- **player:** a transition is no longer than the scenes it sits between [`fd02e67`](https://github.com/forinda/formercial/commit/fd02e673fbeeb0f6743cc567e099b2a9734f66b7)
- **player:** the code view scrolls instead of tearing [`89162fa`](https://github.com/forinda/formercial/commit/89162faac6c7699c19444afa72749e9ca24375ae)
- **render:** await every font weight, one evaluate per frame, no double reveal [`ced01ad`](https://github.com/forinda/formercial/commit/ced01ada62bee1938b84982edae4676cddf0be02)
- **security:** drop the exemption list, which stripped the policy from real pages [`f321151`](https://github.com/forinda/formercial/commit/f3211515acc203fd01c9ec1f3f1431c3c70dd376)
- **security:** put the policy on every page, not only the project ones [`ed7495c`](https://github.com/forinda/formercial/commit/ed7495c548c1a5abca34eba2da738529bcd36778)
- **trust:** ignore a trust answer about a project that has moved on [`1b7b982`](https://github.com/forinda/formercial/commit/1b7b9823cbd8893a8f35afec1b3539503f33bca4)
- **trust:** do not let the editor run new code while the save is in flight [`da77e5a`](https://github.com/forinda/formercial/commit/da77e5a750431e4a4e6b8dcbeb4bfbe1d9a9a5f8)
- **trust:** do not carry a code-free project's trust onto its first code [`a8284a5`](https://github.com/forinda/formercial/commit/a8284a50d228c26900677a2e88789b7311ba9680)
- **editor:** recover after a refused trust, and stop overstating what saving does [`0be2572`](https://github.com/forinda/formercial/commit/0be257253d46fa220afb299dcc900872e715bb62)
- **trust:** record a trust decision against the code that was shown [`fead5e2`](https://github.com/forinda/formercial/commit/fead5e29317fec9cdce423f6ad90855762536417)
- **editor:** say what the trust prompt actually covers [`b2f5464`](https://github.com/forinda/formercial/commit/b2f54646b0812d5adfcb6c73f7c5b3364251b265)
- **trust:** cover what a plugin is given, not only its script [`e54bd6c`](https://github.com/forinda/formercial/commit/e54bd6ca757c6c717dde5477f4f7838db6be9066)
- **player:** stop the run ring depending on the frame before it [`a6c5b30`](https://github.com/forinda/formercial/commit/a6c5b30a6983ec8adededfe31452e1c32caf89d8)
- **editor:** keep a plugin block's values intact in its generated form [`3d4b9a1`](https://github.com/forinda/formercial/commit/3d4b9a1c4fb4880c0d4e3818a47c023c4e7a487d)
- **player:** let defineBlock work out which block it is [`4dd10d5`](https://github.com/forinda/formercial/commit/4dd10d56d78cdb182982f8c173da20e64d9f602a)
- **audio:** make duck an amount of ducking, and stop the bed pumping [`a342de0`](https://github.com/forinda/formercial/commit/a342de06e67fbfb117b8aa2392eda17d9f13c023)
- **audio:** lay room tone under the soundtrack [`ba81176`](https://github.com/forinda/formercial/commit/ba81176f4961ed81bc97a52d3f7e8dfad1666989)
- **audio:** crossfade the music bed's loop seam [`3d826af`](https://github.com/forinda/formercial/commit/3d826af9c0143ffbf9f9c58066a3a2df945afbc1)
- **audio:** fade the music bed, bound it, and let it be lifted [`a34a3ca`](https://github.com/forinda/formercial/commit/a34a3ca064a7b8049717efce349bb4eefe87ec2d)
- **audio:** keep the music level on a render that has no voice [`d9ba4a3`](https://github.com/forinda/formercial/commit/d9ba4a31ceb6ef292cfe96fbdc1b8379f55f22ff)
- **audio:** normalise the soundtrack to -14 LUFS under a peak ceiling [`655849e`](https://github.com/forinda/formercial/commit/655849e3936c38a61229191c7a499b04b415f8b5)
- **audio:** mix at 48 kHz stereo, and run the soundtrack to the end [`44e9b04`](https://github.com/forinda/formercial/commit/44e9b04d087093cc8a15a133e66a181636efa920)

### ⚡ Performance

- **render:** draw a render in several browsers at once [`3f41bfc`](https://github.com/forinda/formercial/commit/3f41bfca8ccae5f91bb65af60aef5aedac08e58f)
- **render:** one ffmpeg pass, tagged BT.709, faststart, lossless capture [`6614e81`](https://github.com/forinda/formercial/commit/6614e81b518a0af1cbe49b65b1851cd0bbbfd15e)

### ♻ Refactors

- **blocks:** a block's own rules live with the block [#151](https://github.com/forinda/formercial/pull/151) [`39d7eee`](https://github.com/forinda/formercial/commit/39d7eee62d2d451efc2142a6cc94e32d13f4d981)
- **player:** remove break, shatter and crumble [`8aafb61`](https://github.com/forinda/formercial/commit/8aafb61472495b0380023ee747147f175dfa5497)
- **player:** one easing vocabulary instead of five inlined curves [`86c80cb`](https://github.com/forinda/formercial/commit/86c80cb8ac8350b38f50ba0a35e00822ae3a6916)
- **player:** put transitions in a registry [`e147ad9`](https://github.com/forinda/formercial/commit/e147ad9eb9f7519f7094e4ed4ca3ecc047c4820d)
- **storage:** name the Files contract a workspace needs [`c88b3a7`](https://github.com/forinda/formercial/commit/c88b3a74f408dc309df5f4ab6bfd557b96acf518)

### 📝 Documentation

- put back the head tags, sitemap and cards the port dropped [`fd34c13`](https://github.com/forinda/formercial/commit/fd34c13ea31553d156b24dbf83e350f257aa4db8)
- serve the pages without a redirect on GitHub Pages [`890c575`](https://github.com/forinda/formercial/commit/890c575144dca116d646280bed11fad34b27c656)
- fix what the review found on the ported pages [`6465b45`](https://github.com/forinda/formercial/commit/6465b45e142f589c9f58a1187316cc26ec7a5cc8)
- move the site from VitePress onto ClarusJS [`ed4e7b0`](https://github.com/forinda/formercial/commit/ed4e7b0fd1d97e822f49eca582e5cc638bf992a2)
- catch the pages up with what the code now does [`1c96c24`](https://github.com/forinda/formercial/commit/1c96c2498f67465f7a0885dc7c6c217adb55511b)
- **release:** the name is reserved; say so, so nobody runs it again [`7149c9a`](https://github.com/forinda/formercial/commit/7149c9afd51bfca3cde776222763bc9632857ef6)

### ✅ Tests

- **player:** leave stage3d out of the purity check [`f2abdf7`](https://github.com/forinda/formercial/commit/f2abdf71041e69b35cfe6169ff90803cd28e1f90)
- **player:** prove a frame is a function of t, and fix the doodle pen [`7689e87`](https://github.com/forinda/formercial/commit/7689e878f9c8c8423fb47b6db20abd33bf85d960)
- **project:** pin what a bad block tells you [`631e8e8`](https://github.com/forinda/formercial/commit/631e8e8a1f8478bf9d88409c132d1f4d54872e6e)
- **tools:** hold the job open instead of racing it [`9c4f6cd`](https://github.com/forinda/formercial/commit/9c4f6cd1902dd0781b97db8300a526be8f720609)
- **tools:** prove curl runs in the sandbox before trusting its failure [`b0362fd`](https://github.com/forinda/formercial/commit/b0362fd14904303535f4a340de4d078b5c04aca2)
- **tools:** make the sandbox network test actually detect the network [`0c9b662`](https://github.com/forinda/formercial/commit/0c9b66247a7740a2de5e8d11085cdc0077d57964)
- **tools:** test the sandbox directly, and repair the office-safety control [`31896aa`](https://github.com/forinda/formercial/commit/31896aa67085be0ba5f83dd078e1a36e42894614)

### 📦 Build & CI

- publish the docs when the scripts that build them change [`9c6193d`](https://github.com/forinda/formercial/commit/9c6193df6c0d04b83d94e92068c0db383de853ea)

### 🔧 Chores

- **deps:** kickjs 10.15.1 and kickjs-cli 8.20.1 [#148](https://github.com/forinda/formercial/pull/148) [`6720042`](https://github.com/forinda/formercial/commit/67200422342a6e7043e0500dbe990fbf8430db6c)
- **deps:** glob 15 and minimatch 11.0.31, closing four advisories [`9eba691`](https://github.com/forinda/formercial/commit/9eba691c00fd9c55d706d4b2a33d492f5e61f2f8)
- **deps-dev:** bump the dev-dependencies group across 1 directory with 10 updates [`7e630db`](https://github.com/forinda/formercial/commit/7e630db306b7a396bfea190fa45ccbee3e419b93)
- **deps:** kickjs-devtools 7.19.4, kickjs-testing 8.4.2 [`77271d3`](https://github.com/forinda/formercial/commit/77271d3ee2ca670ce5db9e5e993541dd8c5fcb4d)
- **deps:** kickjs-db 9.0.4 [`f292315`](https://github.com/forinda/formercial/commit/f292315f5bbe14b2b98959d4bd0420258c05014d)
- **deps:** bump es-toolkit from 1.53.0 to 1.54.0 [`dd4a297`](https://github.com/forinda/formercial/commit/dd4a297f537868fdd2aa193b8578d8832d11da25)
- **deps:** bump the production-dependencies group across 1 directory with 22 updates [`56f84d4`](https://github.com/forinda/formercial/commit/56f84d401d4363311d4f9750aef6b523e012721f)
- **deps-dev:** bump the dev-dependencies group across 1 directory with 20 updates [`ba64bff`](https://github.com/forinda/formercial/commit/ba64bfff1c67c9f1c788d326654754f732050e61)

### 📌 Other

- format transitions.ts after the deletions [`9a66036`](https://github.com/forinda/formercial/commit/9a6603681191b068518f12f33fda1d5c4c6a1b28)

## v0.7.0 (2026-11-09)

[Full changelog](https://github.com/forinda/formercial/compare/v0.6.0...v0.7.0)

### 🚀 Features

- **utilities:** signing documents listed, reopened as left, and kept with every signed copy [`e4b5690`](https://github.com/forinda/formercial/commit/e4b5690bf046189cb05fbc788fda190b1d373590)
- **utilities:** keep signing documents until deleted, with every signed copy as a version [`6d55629`](https://github.com/forinda/formercial/commit/6d556292c805406d7c083fecb0a42a338c5d063d)
- **utilities:** any ink colour for signatures, text and ticks [`c170e7c`](https://github.com/forinda/formercial/commit/c170e7ca446c54c024990fb527c2bdae74635598)
- **utilities:** the signing workspace on phones [`f3957b6`](https://github.com/forinda/formercial/commit/f3957b6110b7331ad6b3f0984a5911ca69802bd8)
- **utilities:** digitally sign at Finish [`28d0a8a`](https://github.com/forinda/formercial/commit/28d0a8a6dc2f6d92171dd98d68b2dac3e48b0587)
- **utilities:** name the signing tools, with a rail that folds to icons [`a34f73c`](https://github.com/forinda/formercial/commit/a34f73ce4e2e2dd3b67bc8071ee0983e8cea5b10)
- **utilities:** draw, upload or type a signature [`6f01c65`](https://github.com/forinda/formercial/commit/6f01c65bbde8836a61f88fe05ae88fe2534da735)
- **utilities:** remember signatures on this machine [`401ea41`](https://github.com/forinda/formercial/commit/401ea4164ea08f704a84c6319464cf74acfd0022)
- **utilities:** a workspace for signing PDFs [`8186064`](https://github.com/forinda/formercial/commit/81860642b215b187450c1e7f97e3aa4390eb0726)
- **utilities:** stamp placed items into a PDF [`cc65c18`](https://github.com/forinda/formercial/commit/cc65c187d7ea6c015202f09086a6467c2191a3b5)
- **utilities:** the signing workspace's item list [`8ca03c9`](https://github.com/forinda/formercial/commit/8ca03c95ea145c86f16de256a04f2e499dd7d90e)
- **utilities:** PDF merge, split, compress, pictures, text and signing [`bc624bc`](https://github.com/forinda/formercial/commit/bc624bc11dcc9b490cd34d89511b9b036c6d888e)
- **utilities:** self-hosted converters with a drop zone and previews [`943b35e`](https://github.com/forinda/formercial/commit/943b35e6aed2eeb4cfab955746afa426d1e19cdf)
- **fun:** solo arcade with 41 games from canvas-games [`e3870c4`](https://github.com/forinda/formercial/commit/e3870c4cee3179dd6e7d696499544cf7920c4882)
- **fun:** Fun Club rooms with multiplayer sudoku over kickjs-ws [`54e0476`](https://github.com/forinda/formercial/commit/54e0476f85051cd2446b02d1e62ae8ed4d8b98fc)
- **memes:** post-card layout and timed text [`a1f9f67`](https://github.com/forinda/formercial/commit/a1f9f679186411ee52c717c90d622bec769b1a67)
- sections, a meme generator and a Fun Club page [`bd06544`](https://github.com/forinda/formercial/commit/bd06544cfe1c5576d89a5433471bed1519ab0f1f)
- **player:** gif block, frames drawn by scene time [`7fcac53`](https://github.com/forinda/formercial/commit/7fcac53aa6f57d3a5c9866e9591fb47f39f59d0c)
- **projects:** numbered pager with first and last page buttons [`9f4d8f6`](https://github.com/forinda/formercial/commit/9f4d8f636377ce27b89e74132fafe2d23ceee63c)
- **projects:** tabs, search, pages, cards or table, and render thumbnails [`3fad4d4`](https://github.com/forinda/formercial/commit/3fad4d4d585b436074a215a9d67a0766c4e55643)

### 🐛 Bug Fixes

- **utilities:** signing workspace minor fixes from the final review [`6d7fd24`](https://github.com/forinda/formercial/commit/6d7fd24c804890e54a29a46c126045bd46eeab75)
- **utilities:** final review fixes for the signing workspace [`32147ed`](https://github.com/forinda/formercial/commit/32147edb911bbdf3b9bb71a53c5794969ea353c0)
- **utilities:** let go of abandoned jobs, steadier autosave, PDF.js cleanup [`a6a8c4d`](https://github.com/forinda/formercial/commit/a6a8c4daf25ca563c0764a0fb89c653122b71dfa)
- **utilities:** signing jobs bound to their document, kept by the server when done [`7ab0339`](https://github.com/forinda/formercial/commit/7ab033957d729cccfa81aab5d2c17355c764c5a3)
- **utilities:** review fixes for kept signing documents [`2f14072`](https://github.com/forinda/formercial/commit/2f140726311a698589406e7a23a32d0931099215)
- **utilities:** a pinch that starts on an item zooms instead of moving it [`d5834da`](https://github.com/forinda/formercial/commit/d5834dacf5623badd470b9cf849ff55c8bae47d9)
- **utilities:** sign in a worker that the time limit can stop [`4d99ae9`](https://github.com/forinda/formercial/commit/4d99ae9d2e7252e92addfe639a37528204326aa1)
- **utilities:** PDF programs need the sandbox too [`d777148`](https://github.com/forinda/formercial/commit/d7771487e5fdd486ac2abeed5f4a3e994ad7f07d)
- **utilities:** recalculate spreadsheets on load, and say when the sandbox is refused [`081af05`](https://github.com/forinda/formercial/commit/081af055fcaff8bd9cc220e5ffc959c6200fe26a)
- **utilities:** pin LibreOffice's link and recalc settings, and need the sandbox [`37345ed`](https://github.com/forinda/formercial/commit/37345ed8a5fe6e0b3c0cf226eed1a74b527f2e02)
- **utilities:** keep untrusted documents from reaching outside the job [`8f2c7f3`](https://github.com/forinda/formercial/commit/8f2c7f38d947583422df376c1650102a8b83b547)
- **fun:** only real room codes reach the room page [`162f8e8`](https://github.com/forinda/formercial/commit/162f8e84c7cbeb57ceb15442369823a7d591cd77)
- address review on run panels, render names and the code ring [`90ac432`](https://github.com/forinda/formercial/commit/90ac43205231b630510360611f64d60c78c0934a)
- **render:** stamp render files and history in local time [`34ae3ba`](https://github.com/forinda/formercial/commit/34ae3baa2137c8edfeff1f4239592de269e86b34)
- **player:** keep run and revise code readable [`42ff8fb`](https://github.com/forinda/formercial/commit/42ff8fb1e6f9270e484ab4ea95bf4ed6d4b1c6b3)
- **projects:** read controls from the browser's address, list every render page [`fee19b5`](https://github.com/forinda/formercial/commit/fee19b50d09ca9dd1c58378e91eba3cfe8f9be1f)

### 🔧 Chores

- ignore .playwright-mcp [`06752fe`](https://github.com/forinda/formercial/commit/06752fe35721b96f39bf7314e306da735c52fedb)

### 📌 Other

- format styles.test.ts so the format check passes [`5c58ca3`](https://github.com/forinda/formercial/commit/5c58ca390d227634c35a7b93819f01eb3a045c8b)

## v0.6.0 (2026-11-02)

[Full changelog](https://github.com/forinda/formercial/compare/v0.5.2...v0.6.0)

### 🚀 Features

- **captions:** time captions from the voice's words, and light each word [`97dae94`](https://github.com/forinda/formercial/commit/97dae940e1d6eae0b68fdde9737b9f87e926a96c)
- **blocks:** give the run block tabs, so steps can follow a call across files [`242098b`](https://github.com/forinda/formercial/commit/242098be65b0e982b4148102d507e04bc5caf224)
- **blocks:** add a revise block that changes code a step at a time [`e2e84e6`](https://github.com/forinda/formercial/commit/e2e84e62bdfb2c0dbeafd4cdb11255d5b2ae4ce9)
- **blocks:** let a run block move a row of values with its code [`40e4e59`](https://github.com/forinda/formercial/commit/40e4e596b1982bc7a775d10f98dadcdd22d3a6a8)
- **blocks:** add a run block that steps through code [`a5ceb51`](https://github.com/forinda/formercial/commit/a5ceb51532a0a14b79ec777ceffc1c09552df9d3)

### 🐛 Bug Fixes

- **blocks:** edit revise chapters in the editor, diff steps once [`e1fddf7`](https://github.com/forinda/formercial/commit/e1fddf7edd7a6886e9fd94b50af0a3ee77c3c3eb)
- **blocks:** reject run box ids that clash and focus on missing parts [`e25f085`](https://github.com/forinda/formercial/commit/e25f08562f0f0e4d7ffdc0eb642ca56f5049bb93)

## v0.5.2 (2026-11-02)

[Full changelog](https://github.com/forinda/formercial/compare/v0.5.1...v0.5.2)

### 🚀 Features

- **doodle:** reflow wide drawings for 9:16 and check for small text [`8eaa9db`](https://github.com/forinda/formercial/commit/8eaa9db140a246a9acc05636d8858b03328fabb6)

### 🐛 Bug Fixes

- **doodle:** keep reflow safe on odd paths and many parts [`eb373a5`](https://github.com/forinda/formercial/commit/eb373a58af3c93dc2679146d15781379a6877cb2)

### 🔧 Chores

- **deps:** bump the production-dependencies group with 2 updates [`34b8368`](https://github.com/forinda/formercial/commit/34b83685a1f1b947f3a149ace2ead348139d6797)

## v0.5.1 (2026-11-02)

[Full changelog](https://github.com/forinda/formercial/compare/v0.5.0...v0.5.1)

### 🐛 Bug Fixes

- **blocks:** measure array text instead of estimating it [`680c494`](https://github.com/forinda/formercial/commit/680c49442c1463e7e5c6d37668d6aa687648b064)
- **blocks:** shrink array text to fit its cells [`323d4f7`](https://github.com/forinda/formercial/commit/323d4f7a49ca547bdda27b2085ec5c87139d2f4d)

## v0.5.0 (2026-11-02)

[Full changelog](https://github.com/forinda/formercial/compare/v0.4.0...v0.5.0)

### 🚀 Features

- **doodle:** draw with a better pen [`d20d96f`](https://github.com/forinda/formercial/commit/d20d96ffdfcf6059d992474cd4b322883b5443ab)
- **blocks:** add array and stack blocks that show code at work [`aad2455`](https://github.com/forinda/formercial/commit/aad2455b49154afd01872fed4a093cd12fd2b5c2)

### 🐛 Bug Fixes

- **blocks:** reject impossible steps, and fix the CI timeout [`a8acc84`](https://github.com/forinda/formercial/commit/a8acc845949d934735543b2de1e7863071e09419)
- **blocks:** address review findings [`a6bee25`](https://github.com/forinda/formercial/commit/a6bee259c2b1d9b39fce59b2065f8217c5b9cc95)
- **blocks:** keep array steps inside the row [`05e76e1`](https://github.com/forinda/formercial/commit/05e76e12fd2ccf99ad0fdb96dcf878628db5701f)

## v0.4.0 (2026-11-01)

[Full changelog](https://github.com/forinda/formercial/compare/v0.3.0...v0.4.0)

### 🚀 Features

- **captions:** show long captions in short timed pieces [`84c8acf`](https://github.com/forinda/formercial/commit/84c8acf45c049d5757d4dd9e6d773df108e067de)

### 🐛 Bug Fixes

- **editor:** make the code larger [`4ec3627`](https://github.com/forinda/formercial/commit/4ec3627bbf4352cf5a11c5d8c63d2ede65ed94f8)
- **captions:** address review findings [`ff471c3`](https://github.com/forinda/formercial/commit/ff471c3927e363b10fb3f242ca4ea624d41fcadf)

## v0.3.0 (2026-11-01)

[Full changelog](https://github.com/forinda/formercial/compare/v0.2.3...v0.3.0)

### 🚀 Features

- **blocks:** add an editor block that scrolls longer code [`872808b`](https://github.com/forinda/formercial/commit/872808bd895f87227ec39fd8df0cbad81739733c)
- **doodle:** let a label use the mono font [`46600ca`](https://github.com/forinda/formercial/commit/46600cad79539c5b15e24b54998a8dc7f5a089d8)
- **blocks:** add a stage3d block for 3D scenes written as data [`32d44de`](https://github.com/forinda/formercial/commit/32d44de7f507f11cdcd3b2b7170d7ed8f164c66a)

### 🐛 Bug Fixes

- **editor:** address review findings [`8d42770`](https://github.com/forinda/formercial/commit/8d42770425a7727a7d87e2611624336b602d582e)
- **stage3d:** address review findings [`c4917d9`](https://github.com/forinda/formercial/commit/c4917d9412a83f0c4421a2aff3a4ba4223e0554f)
- **stage3d:** release GPU memory when a scene closes [`189c978`](https://github.com/forinda/formercial/commit/189c978539f156804a03c1d2ffc0c5b89c3b1603)
- **stage3d:** give a project's 3D scenes a total budget [`ba34032`](https://github.com/forinda/formercial/commit/ba34032c9b75b830dfec0a32dd88a0d77f9ba1b7)
- **stage3d:** keep shared models and scenes within limits [`67de5a0`](https://github.com/forinda/formercial/commit/67de5a07512533ee51faa133913424e1bcc1bc25)

### 📝 Documentation

- add a guide to 3D scenes [`520f7f5`](https://github.com/forinda/formercial/commit/520f7f5fdbcaa51676a9c2e9a5ed6155343c0e37)

## v0.2.3 (2026-11-01)

[Full changelog](https://github.com/forinda/formercial/compare/v0.2.2...v0.2.3)

### ⚠ Breaking Changes

- **presets:** make the language presets focused lessons [`bb6c443`](https://github.com/forinda/formercial/commit/bb6c443b8974b53d1384b0bfd422ab8bcc44a273)

### 🐛 Bug Fixes

- **presets:** leave time to try each challenge [`8bf4961`](https://github.com/forinda/formercial/commit/8bf4961a0e51b4d964e5c4eb231545d0e03e4ae4)

### 📝 Documentation

- add a guide to making teaching videos [`597e437`](https://github.com/forinda/formercial/commit/597e43718aff910a0e39ffc014023edd7ef0149a)

## v0.2.2 (2026-10-31)

[Full changelog](https://github.com/forinda/formercial/compare/v0.2.1...v0.2.2)

### 🚀 Features

- **studio:** stop renders on shutdown and show the queue in DevTools [`9b0a868`](https://github.com/forinda/formercial/commit/9b0a86875291d8245a9ec238df9725a04cc77252)
- **dev:** add KickJS DevTools under kick dev [`6f9cbdd`](https://github.com/forinda/formercial/commit/6f9cbddabd66993185f62238936fafc8e9324e22)
- **blocks:** add an icon block with Iconify search [`d4d7a20`](https://github.com/forinda/formercial/commit/d4d7a20a5889a6f4780526ebf4473eca87fb49da)
- **logs:** show render and voice activity in the console [`94eca71`](https://github.com/forinda/formercial/commit/94eca71acc2cc9355dd0c0957f032fa89799f950)

### 🐛 Bug Fixes

- **voice:** don't count scenes with no spoken line as lines to generate [`64656e0`](https://github.com/forinda/formercial/commit/64656e0edabb58c526fd17d163bddfb7face9554)
- **player:** keep an icon's shape when it's wider than the scene [`8287e1d`](https://github.com/forinda/formercial/commit/8287e1d54949b463e0e188db9ae4034a88453c27)
- **player:** center the end card and stop clipping the wordmark [`f66581d`](https://github.com/forinda/formercial/commit/f66581d3d4137d0a0be7ca0778c823d6c7f1a966)

### ♻ Refactors

- **projects:** replace Studio with injected services [`b00cc94`](https://github.com/forinda/formercial/commit/b00cc949c5fe23f79c8cc0e357a83bdd584e8ae1)
- **core:** group core into project, storage, assets and media [`4ea6f24`](https://github.com/forinda/formercial/commit/4ea6f2482b55ba5eff8bd5a89729bc29586c63f5)
- **projects:** route controllers to use cases, return values and throw HttpException [`196b46e`](https://github.com/forinda/formercial/commit/196b46e116b1983741e526afc987b89c6b61ece5)

### 📝 Documentation

- add the intro video to the docs home and README [`3b09034`](https://github.com/forinda/formercial/commit/3b09034071c1e20b9b678d0ba5ff0fd7d17c8e07)

### 🔧 Chores

- **deps:** bump @forinda/kickjs-devtools to 7.19.1 [`3e76419`](https://github.com/forinda/formercial/commit/3e76419629c864619781fad6167980c969bc10dc)

## v0.2.1 (2026-10-31)

[Full changelog](https://github.com/forinda/formercial/compare/v0.2.0...v0.2.1)

### 🚀 Features

- **fonts:** add fonts from a link to any stylesheet or font file [`b8ae6d4`](https://github.com/forinda/formercial/commit/b8ae6d45f1e9fb761f7916c68011ec6700701595)
- set the pause after each spoken line [`5ef4347`](https://github.com/forinda/formercial/commit/5ef43477251889370d529172843dbfd56d515e39)

### 🐛 Bug Fixes

- **fonts:** let the panel name and weigh any font file link [`656c246`](https://github.com/forinda/formercial/commit/656c24607c208bc529055059963cbb02e566789d)
- code colors are chosen against the box they sit on; long lines shrink further [`9920f3f`](https://github.com/forinda/formercial/commit/9920f3f12227c80e1a76cbd05ae950083ab526fc)
- code blocks read on light themes and on a phone [`657a28c`](https://github.com/forinda/formercial/commit/657a28c3049014d1930cc3be4f1323591115c308)

## v0.2.0 (2026-10-30)

[Full changelog](https://github.com/forinda/formercial/compare/v0.1.2...v0.2.0)

### 🚀 Features

- a release can be re-run: it finishes what's left and repeats nothing [`26deace`](https://github.com/forinda/formercial/commit/26deace98edfad11b745015c64606c1732baf99e)

## v0.1.2 (2026-10-30)

[Full changelog](https://github.com/forinda/formercial/compare/v0.1.1...v0.1.2)

### 🐛 Bug Fixes

- presets download their fonts, so they look the same on any machine; doodle lesson uses Kalam [`3db3fb3`](https://github.com/forinda/formercial/commit/3db3fb358e71b2fabeaf8c37becdbae0034800b7)

### 📝 Documentation

- logo, README banner and badges [`0b6ab65`](https://github.com/forinda/formercial/commit/0b6ab65280ad264bf26b8f86354fe09caecb8daa)

### 📦 Build & CI

- bump pnpm/action-setup from 4 to 6 [`09911e5`](https://github.com/forinda/formercial/commit/09911e59c8a1bc2396cfe3856cd14bd87a8abfa7)
- bump actions/upload-pages-artifact from 3 to 5 [`1e861d3`](https://github.com/forinda/formercial/commit/1e861d30d4b0591675ec9506d33413fcc1d3b9db)
- bump actions/deploy-pages from 4 to 5 [`d88fe6a`](https://github.com/forinda/formercial/commit/d88fe6ab1d3bef685f7b4b5c2070201c366ce8eb)
- bump actions/setup-node from 4 to 7 [`6fb11f8`](https://github.com/forinda/formercial/commit/6fb11f8a916604024f90cc17a9ff759e6edb0d72)
- bump actions/checkout from 4 to 7 [`68a8795`](https://github.com/forinda/formercial/commit/68a879570c954059e9599a77990354948e165926)

## v0.1.1 (2026-10-30)

[Full changelog](https://github.com/forinda/formercial/compare/v0.1.0...v0.1.1)

_No conventional-commit changes since v0.1.0._

## v0.1.0 (2026-10-30)

### 🚀 Features

- more scene transitions: wipe, zoom, iris, flip, blinds, break, shatter, crumble; set how long they last [`c0edead`](https://github.com/forinda/formercial/commit/c0edeadd14790059ef8e33a4b6818b1b6246e4b4)
- drawing board for doodles: draw by hand, place parts, import SVGs, reorder and watch [`8448b27`](https://github.com/forinda/formercial/commit/8448b270ca924fc35f66052c46a3209bf6dd93c0)
- doodle block and a full doodle lesson template; 9:16 captions clear of app buttons [`ea416c9`](https://github.com/forinda/formercial/commit/ea416c902a9e1e31f18065975600864fa99cdc00)
- presets show everything a project can do, with a new showcase preset to cut down [`bc0d1ca`](https://github.com/forinda/formercial/commit/bc0d1ca070a26c9620fa56c94bcf4be058f3babf)
- project history in local SQLite: undo, redo, restore and named steps in the editor, CLI and MCP [`3fb7147`](https://github.com/forinda/formercial/commit/3fb714744c7a87da52dc9cba4416e5a68b0dc37b)
- new editor UI with Tailwind and shadcn components: film-strip timeline, resizable and hidable panes, drag to reorder, themes; user projects stay untracked [`a7f6c3f`](https://github.com/forinda/formercial/commit/a7f6c3f675a6b895137864210b7fd582692af8c3)
- chromium-nvenc driver; renders run at low priority; a failed render no longer leaves ffmpeg running [`af3bde9`](https://github.com/forinda/formercial/commit/af3bde9ac1e3c46d6107cd753a0a0fdd2dbc146e)
- MCP server: agents can create, edit, voice and render projects; kick formercial mcp for stdio; only the editor's own saves keep trust [`a5b7b41`](https://github.com/forinda/formercial/commit/a5b7b41f701e1a120e5c832efb7577c5e811b119)
- FormercialSettings section: validated config for the app and CLI, listed in .env.example; --fps checked [`ee7ef83`](https://github.com/forinda/formercial/commit/ee7ef835fca65b151629a0433bb9df237582d8ba)
- 30-second presets (TypeScript intro, JavaScript basics, Python basics); JS and Python highlighting; fix stage and caption classes lost in the rename [`df4321d`](https://github.com/forinda/formercial/commit/df4321d65da8d6ffcbddd920dc346b84ef749617)
- kickjs-db example project; scenes zoom to fit, captions keep their band, carets hide, code without ligatures [`5cb6dd1`](https://github.com/forinda/formercial/commit/5cb6dd155c3c261c8472a183b0dcbd538b4b41f1)
- kick cxc cli plugin [`0de3043`](https://github.com/forinda/formercial/commit/0de304324f505d20fe5c811649a671b36b198439)
- project-local theme fonts [`b1902d6`](https://github.com/forinda/formercial/commit/b1902d6bcbf3de178116ec53522313c593fc8f57)
- editor, preview, recorder and render panel [`c0cdf96`](https://github.com/forinda/formercial/commit/c0cdf96d32fd02db58f81c26bc1573741bfdff52)
- projects api, render queue and live events [`1b2f0c8`](https://github.com/forinda/formercial/commit/1b2f0c851b7617be90605c8f4fdc732e5043bba8)
- render drivers with the chromium-ffmpeg built-in [`9894922`](https://github.com/forinda/formercial/commit/9894922ccd8a1b725b46e69852221dff357f6590)
- voice providers and project voicing [`0e77185`](https://github.com/forinda/formercial/commit/0e7718539a96b49d2972b62849fb7d7e653d7e86)
- deterministic player and blocks [`ca84ab0`](https://github.com/forinda/formercial/commit/ca84ab0d82a3835bd1994169dbce933dca417fd3)
- timeline, srt and audio graph [`36494b8`](https://github.com/forinda/formercial/commit/36494b89957f022cb54d9225fe3c8a6304e4d73c)
- workspace and work folders over kickjs-storage [`c7e6616`](https://github.com/forinda/formercial/commit/c7e6616463712e6fd5557c291a4b079854a3bd49)
- project schema [`5b7a23a`](https://github.com/forinda/formercial/commit/5b7a23ad165e8e2b456678d3629aa619a2ebe239)

### 🐛 Bug Fixes

- a flip hides the old scene once turned; the Lasting field keeps what's typed [`cd477c3`](https://github.com/forinda/formercial/commit/cd477c3fff26ec8f222c76818cc2a66c649ba14d)
- doodle wobble bends lines, not labels, so small words stay readable [`9196c4a`](https://github.com/forinda/formercial/commit/9196c4acf9542129c9a4f4ff4cce7caa5bb237a3)
- editor checks typed doodle strokes against the schema; stalled font downloads time out [`c268ad0`](https://github.com/forinda/formercial/commit/c268ad0e519fb6415ea5e13dd0b0dab69e354150)
- last doodle label fits its drawing [`5caf725`](https://github.com/forinda/formercial/commit/5caf7259fe70b782dd03698bdadb915d9e134fbd)
- MCP over stdio no longer crashes on a dev session secret; add .mcp.json for agents in this repo [`78619da`](https://github.com/forinda/formercial/commit/78619daa37367c76b6ec7381bf3ee5c8c029932f)
- docs build: link RELEASING.md by full address, since CONTRIBUTING.md is part of the site [`7c743d2`](https://github.com/forinda/formercial/commit/7c743d2e5b7dd0bfb6b9faf84649e06ed49209ee)
- history pages through every step, and a file gone during the watch delay can't crash the server [`56b1ece`](https://github.com/forinda/formercial/commit/56b1ece32bdeaa97ed918fd8ea81e7b59f3ea592)
- burned-in captions don't show twice: the srt goes where players don't auto-load it [`4413f8e`](https://github.com/forinda/formercial/commit/4413f8e35bf4f89c12cd6815cec64d69fa4789fa)
- the editor's own save echo is never a conflict, edits during a save are kept, network errors show; preview timeline memoized [`ebd6d2e`](https://github.com/forinda/formercial/commit/ebd6d2e377f65305ca4355bf4edd370106b24fa1)
- your own edits keep a trusted project trusted; renders refuse scenes still locked [`4c9b99e`](https://github.com/forinda/formercial/commit/4c9b99e0f858f2582e7827229ab9cddd7bd015f2)
- a dying encoder fails the render instead of hanging the queue; check scene errors every frame; chromium off /dev/shm [`aebde89`](https://github.com/forinda/formercial/commit/aebde893843519e7f3e646034823cae97ee41b7f)
- trust lives in the user's config, not next to the projects; kick cxc render refuses untrusted custom scenes; fonts stored once; fit after fonts load [`554ed1a`](https://github.com/forinda/formercial/commit/554ed1ae5889f80e12eb86f1e81521a581085cd6)
- theme colors and font names are plain values, since they're written into CSS [`9d9d569`](https://github.com/forinda/formercial/commit/9d9d569f6506c13ec470414c3f5ecc5474273c6d)
- chromium calls time out instead of hanging a render; longer timeout for ffmpeg-heavy voice tests [`361a184`](https://github.com/forinda/formercial/commit/361a184237eb348add0b9ffef7006793987a3d8e)
- local-only checks the peer address and exact origin; chromium launch times out [`f61c02c`](https://github.com/forinda/formercial/commit/f61c02c228462ede3857e497064b4364694b6998)
- answer only this machine, render from loopback, sandbox served files, bound fps, local-only ffmpeg inputs [`be1a064`](https://github.com/forinda/formercial/commit/be1a0648e5d38a7471f1c60dda30a96a93192745)
- custom scenes run only in trusted projects; scene ids and work-folder paths can't escape [`f558f4b`](https://github.com/forinda/formercial/commit/f558f4b8fe31f6292b3a78cb67e76c7b38f2051d)

### ♻ Refactors

- import across folders through the @/ alias [`726a5a8`](https://github.com/forinda/formercial/commit/726a5a83a170e9cb2381681ece88411723ddf522)

### 📝 Documentation

- sitemap and Google site verification for the docs site [`e8e69e6`](https://github.com/forinda/formercial/commit/e8e69e6f4356a2aa1adfdfc6a1109a3967b623c5)
- contributor setup runs the checks first; pnpm dev keeps running [`99c0331`](https://github.com/forinda/formercial/commit/99c03315b70dca44d49d61e682d7e2da25fa6aac)
- GitHub Pages site (VitePress) for running locally, configuration and reference; docs/ stays local and ignored [`1778ac3`](https://github.com/forinda/formercial/commit/1778ac34ed2a2626339e628e0edb4913a9915f6b)
- Apache-2.0 license, NOTICE, contributing guide, code of conduct, security policy, architecture, CI and issue templates [`cdaf8b8`](https://github.com/forinda/formercial/commit/cdaf8b8186a405c1a25099f38902ee2638c6b20c)
- readme for making, scripting and rendering commercials [`6b94622`](https://github.com/forinda/formercial/commit/6b94622c2097347d4769be7ad60e7fe34f6bbd97)
- readme; remove the spike [`7393306`](https://github.com/forinda/formercial/commit/739330652b39ec1148a11130d9c7c3cd2c3e9c6b)
- commercial creator design, plan and kick/db spike [`75a5033`](https://github.com/forinda/formercial/commit/75a5033c8fb0dde4c52939fdba22a8f32455ab2f)

### ✅ Tests

- wait for the render queue's outcome, not a fixed time; fit the last doodle label [`fcaf1d3`](https://github.com/forinda/formercial/commit/fcaf1d3cd291a90943c5a60dd576f62f06b802eb)

### 📦 Build & CI

- generate kick types before tsc; a fresh checkout doesn't have them [`056271a`](https://github.com/forinda/formercial/commit/056271a5b753f29524a5be17012d470e40c8301f)
- docs deploy gets Pages permissions only in its deploy job, publishes from main only; checkouts drop credentials [`872f53d`](https://github.com/forinda/formercial/commit/872f53d230dc73ba920a458354c25846c77580f0)

### 🔧 Chores

- add release script [`24f4bc1`](https://github.com/forinda/formercial/commit/24f4bc188b24a3a4a7bb37ffd3c9506678266625)
- add Dependabot config [`5256537`](https://github.com/forinda/formercial/commit/52565372513850a0b1f7b6e6ad28156efcfe0ac6)
- rename to formercial (kick formercial, FORMERCIAL_*, window.formercial, ~/.config/formercial); CLI renders run without hot reload [`f4625f0`](https://github.com/forinda/formercial/commit/f4625f005ec955025d7840f42532b359cf018d57)
- drop template examples, add happy-dom, storage 0.4 [`996d4ea`](https://github.com/forinda/formercial/commit/996d4ead04e6c8392122178ec0e1244ab4af65cf)
- scaffold inertia app with storage [`983dbf2`](https://github.com/forinda/formercial/commit/983dbf28dc297e81a12ded4f2bff8bf92377ac3c)

