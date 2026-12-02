#!/bin/sh
# Host for the PRTS editor terminal: waits for a folder on the fifo, runs nvim there, repeats.
# The terminal never exits, so Herdr keeps the layout block that shows it.
sock=$1; fifo=$2
[ -p "$fifo" ] || { rm -f "$fifo"; mkfifo "$fifo"; }
while :; do
  IFS= read -r dir <"$fifo"
  rm -f "$sock"
  cd "$dir" 2>/dev/null || cd "$HOME"
  nvim --listen "$sock"
  clear
done
