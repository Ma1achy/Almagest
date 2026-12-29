// Make every buffer and texture readable, and remember what each bind group holds.
{const D=GPUDevice.prototype,cb=D.createBuffer,ct=D.createTexture,cg=D.createBindGroup,cv=GPUTexture.prototype.createView
D.createBuffer=function(x){return cb.call(this,x.usage&3?x:{...x,usage:x.usage|4})}
D.createTexture=function(x){return ct.call(this,{...x,usage:x.usage|1})}
GPUTexture.prototype.createView=function(x){const w=cv.call(this,x);w.__tex=this;return w}
D.createBindGroup=function(x){const g=cg.call(this,x);g.__e=new Map([...x.entries].map(e=>[e.binding,e.resource]));return g}}
