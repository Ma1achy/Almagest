"""reserved.py DIR: names declared in WGSL files that are reserved words"""
import re, sys, pathlib
W=set("NULL Self abstract active alignas alignof as asm asm_fragment async attribute auto await become binding_array cast catch class co_await co_return co_yield coherent column_major common compile compile_fragment concept const_cast consteval constexpr constinit crate debugger decltype delete demote demote_to_helper do dynamic_cast enum explicit export extends extern external fallthrough filter final finally friend from fxgroup get goto groupshared highp impl implements import inline instanceof interface layout lowp macro macro_rules match mediump meta mod module move mut mutable namespace new nil noexcept noinline nointerpolation non_coherent noncoherent noperspective null nullptr of operator package packoffset partial pass patch pixelfragment precise precision premerge priv protected pub public readonly ref regardless register reinterpret_cast require resource restrict self set shared sizeof smooth snorm static static_assert static_cast std subroutine super target template this thread_local throw trait try type typedef typeid typename typeof union unless unorm unsafe unsized use using varying virtual volatile wgsl where with writeonly yield".split())
bad=0
for p in pathlib.Path(sys.argv[1]).rglob('*.wgsl'):
    for i,l in enumerate(p.read_text().splitlines(),1):
        l=l.split('//')[0]
        for m in re.finditer(r'\b(?:let|var(?:<[^>]*>)?|fn|struct|const|override|alias)\s+([A-Za-z_]\w*)|([A-Za-z_]\w*)\s*:\s*(?:vec|mat|f32|u32|i32|bool|array|ptr|atomic)',l):
            n=m.group(1) or m.group(2)
            if n in W: bad+=1; print(p.name,i,n)
print('reserved names:',bad)
