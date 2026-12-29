# idle.sh: 0 when the processor is at least 65 % idle over two 3 s samples
top -l 3 -s 3 -n 0 | awk '/CPU usage/{n++; sub("%","",$7); if(n>1){printf "idle %s ",$7; if($7<65) bad=1}} END{print ""; exit bad}'
