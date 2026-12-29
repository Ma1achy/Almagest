p="src/photometric/dust-volume.ts"; s=open(p).read(); i=s.index("  private ksPipes: {"); j=s.index("  } | null = null;\n",i)+len("  } | null = null;\n")
s=s[:i]+"  private ksPipes: (MarchKernels & { prepScan: GPUComputePipeline }) | null = null;\n"+s[j:]; open(p,"w").write(s)
