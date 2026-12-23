"""Check data only, never a target or an input: measured bright Milky Way H II regions. Binder & Povich 2018 (arXiv:1808.00454): l, b, distance table 1; aperture
radius (pc) and N_C' (1e49/s, Planck radio, Te 1e4 K) table 2. W4, Wd 1: no radio value there, left out. Rosette: Planck XXXIV
(arXiv:1501.00922) 1.6 kpc, 19 pc, n_e 12.3. Mean density [D]: Q = 4/3 pi R^3 alpha_B n^2 at 1e4 K; R is the aperture, so it is a floor."""
import math
R = [("Flame",206.5,-16.3,.33,1.5,.03),("Orion",209.0,-19.4,.41,2.7,.2),("W40",28.8,3.5,.49,3.3,.04),("RCW 36",265.1,1.4,1.09,5.2,.12),
("Lagoon",6.0,-1.2,1.17,4.4,1.1),("Trifid",7.1,-.3,1.57,7.7,1.5),("NGC 6334",351.1,.5,1.63,9.4,2.8),("RCW 38",268.0,-1.1,1.7,10.5,2.6),
("Eagle",17.0,.8,1.71,10.2,1.6),("Berkeley 87",75.7,.3,1.74,4.3,.34),("NGC 6357",353.2,.9,1.78,13.4,6.4),("M17",15.1,-.7,1.82,12.2,7.4),
("W3",133.9,1.1,2.18,8.5,2.9),("W42",25.4,-.2,2.2,3.3,1.9),("W33",12.8,-.2,2.40,8.4,4.6),("G333",333.6,-.2,2.6,7.0,11.1),
("NGC 7538",111.5,.8,2.65,6.2,1.3),("Carina",287.7,-.8,2.69,50.0,29.0),("NGC 3576",291.3,-.8,2.77,10.4,4.0),("G305",305.3,.1,3.59,42.6,19.5),
("RCW 49",284.3,-.3,4.4,25.1,26.3),("W51A",49.5,-.3,5.1,47.2,33.5),("W43",30.8,0,5.5,12.0,57.4),("G29.96",30.0,0,6.2,17.5,15.4),
("NGC 3603",291.6,-.5,7.0,25.2,31.1),("W49A",43.2,0,11.4,22.2,38.3)]
pc = 3.0857e18
for n,l,b,d,r,q in R:
    print(f"{n:12s} {l:6.1f} {b:6.1f} {d:6.2f} kpc  R {r:5.1f} pc  Q {q:5.2f}  n_rms {math.sqrt(q*1e49/(4/3*math.pi*(r*pc)**3*2.59e-13)):6.0f}  angular R {math.degrees(r/d/1000)*60:5.1f}'")
for far in (1,2,3,4): print(far, 'kpc: regions', sum(x[3]<=far for x in R), 'over 1e49:', sum(x[3]<=far and x[5]>=1 for x in R), 'Q', round(sum(x[5] for x in R if x[3]<=far),1))
