---
title: Cool Software
pubDate: 2026-12-09
desc: Projects I find useful or fun
tags: ["tech", "foss", "linux"]
draft: false
---

A list of software projects that I find cool.
To be updated over time.

## Linux Distributions

Since I've only used distros from the Arch lineage for any meaningful time, that is all this list has right now.
Nothing against other distro families, I've just enjoyed my time staying in the Arch clan since starting with Linux.

### [Arch Linux](https://archlinux.org)

Although it's considered the 🤓 of Linux distros, using Arch is quite painless after taking the time to understand Linux basics.
Forums will meme about _READING THE WIKI_, but the Arch Wiki truly is a great resource once you learn the Linux lingo.

The package manager `pacman` is simple, fast, and oddly satisfying to use.
In the case that software you want to use is not in the main repos, it is almost certainly on the AUR.
If it isn't, creating your own package is not too difficult either.

One distinctive of Arch compared to the other "mainline" distros is that it takes a minimal approach to pre-installed packages.
When you are just starting out, the lack of seemingly basic packages may be a burden, but once you understand the components of a desktop environment, you can easily install only what you need.
The `archinstall` command in the ISO also has a lot of great desktop options to quickly spin up any desktop you want to test.

![Arch rice with Hyprland](../images/arch_hyprland.webp)
_Arch with Hyprland_

### [CachyOS](https://cachyos.org/)

Cachy is an Arch-derivate that comes with a desktop and gaming software setup out of the box.
If you are a new user who does not want to spend a long time setting up a desktop, installing custom kernels, and tuning the system, Cachy comes fully furnished.

That being said, if you are autistic about the number of packages installed on your system (or you value minimalism), your best bet is to go with vanilla Arch.

### [Artix](https://artixlinux.org/)

Artix is another Arch-derivate with SystemD gutted and the option of other init systems (OpenRC, dinit, runit).
Without delving into the debate, Artix often sees faster boot times (in my experience) and less feature creep from SoystemD.

That being said, the init system particulars should not concern the new Linux user, so I would not recommend Artix for the new user.
A byproduct of the changed init system is the smaller Artix repos and the inapplicability of some Arch wiki articles.

## Window Managers & Compositors

<!-- ### Hyprland -->

### [mangowm](https://mangowm.github.io/)

mangowm, despite its name, is a Wayland compositor that has become a Hyprland competitor with a focus on speed and different tiling modes.

I use mango daily on my desktop, and I haven't run into any issues with it since trying it out.
It also plays nice with [Dux Shell](https://duxlabs.dev/) if you are looking for a pre-configured, easy-to-use tiling desktop setup.

![CachyOS rice with mangowm and Dux Shell](../images/cachy_mango.webp)
_CachyOS with mangowm and Dux Shell_

### [oxwm](https://github.com/tonybanters/oxwm)

oxwm is a young, dwm-inspired window manager written in Zig.
Like dwm, it is fast and minimal but includes its own status bar.
Unlike dwm, it allows hot-reloading via the Lua config.

If you are scukless-pilled and love compiling your configs from a C header, then you'll likely not want to switch.
However, if you like minimal and fast window managers and do not like configuring polybar, then oxwm is a great fit.
It is still relatively young, but development is active.

oxwm is my current wm of choice for my Thinkpad T480 because it is lightweight, fast, and gets great battery life.

![oxwm rice](../images/oxwm.png)
_oxwm with XLibre and Artix running on a T480._

## Miscellaneous

### [Vicinae](https://www.vicinae.com/)

Vicinae is a Raycast-like launcher for Linux.
It includes an app menu, file search, window switcher, calculator, emoji picker, and many more features.
The extension system is compatible with Raycast in addition to its own first party system.

I would not call this program minimal, and dmenu fans would probably have some critical thoughts, but it is quite fast.
Vicinae is written in C++ and runs a server in the background, which makes toggling it practically instant, but that comes at the cost of 40-70MB of RAM.

![Vicinae open on a mangowm desktop](../images/vicinae.webp)
_Vicinae open on a mangowm desktop_
