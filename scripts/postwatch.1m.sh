#!/bin/bash
# <swiftbar.hideAbout>true</swiftbar.hideAbout>
# <swiftbar.hideRunInTerminal>true</swiftbar.hideRunInTerminal>
# <swiftbar.hideDisablePlugin>true</swiftbar.hideDisablePlugin>
curl -fsS -m 3 http://127.0.0.1:7460/swiftbar || printf '◌ | sfimage=newspaper\n---\nPostwatch is not running\n'
