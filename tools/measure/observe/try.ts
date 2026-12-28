import {lightBetween} from '../../../src/observe/sky/stars'; import {starlightS10} from '../../../src/observe/sky/night';
for(const [l,b] of [[0,0],[0,-6],[80,2],[180,0],[120,40],[200,80]] as const) console.log(l,b,starlightS10(l,b),lightBetween(6.5,12,l,b).toFixed(0),lightBetween(6.5,20,l,b).toFixed(0));
