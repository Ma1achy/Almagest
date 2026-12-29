#!/bin/zsh
# lim.sh <secs> <cmd>: end the command with TERM after that time, so a browser it runs closes too
exec perl -e 'my $s=shift; my $p=fork; if(!$p){exec @ARGV} $SIG{ALRM}=sub{kill "TERM",$p}; alarm $s; waitpid $p,0; exit($?>>8|($?&127))' "$@"
