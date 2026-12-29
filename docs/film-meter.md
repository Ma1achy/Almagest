# The film meter

What automatic exposure makes of six test scenes, for every film that is scanned: the level (0 to 255) of the brightest tenth of the print.
Worked out with the shader's own functions, without grain or light that spreads (`tests/unit/film-exposure.test.ts`, which holds the limits).

- **Aim.** Each film has its own (`src/photometric/film/aims.json`): the stops under middle grey at which the spiral of the accepted prints of
  12 December comes out with its brightest tenth at 112, on a slide at 62. The prints have 110 to 120, the slides 59 to 72. Negatives need
  -0.05 to 2.25 stops, instant prints 0.4 to 2.2, slides 1.7 to 2. A film without its own takes 0.6, a slide 1.6.
- **Sunlight.** Where the brightest tenth is brighter than 16 cd/m², the centre-weighted mean stays, as the tenth is cloud or sky there.
  Under 1/16 cd/m² the brightest tenth rules, and between the two they pass over into each other.
- **Limits.** 90 to 220, on slides and plates 50 to 220, in sunlight up to 245, and no more than a fiftieth of the print paper white.
  A slide or plate is a film of contrast 2 and more. The accepted prints have 94 to 125, slides 59 to 72, and no paper white.
- **Left out.** Aerochrome 1443 and Ektachrome EIR record infrared light in red and next to nothing else; for them only something in the
  picture has to be well exposed. The scenes have no places in them, so nothing is said here of the spot meter.

| film | start view | spiral outside | planet by day | star close | bright nebula | black hole disc |
|---|---|---|---|---|---|---|
| portra | 154 | 168 | 195 | 160 | 174 | 201 |
| portra_lab | 210 | 213 | 237 | 223 | 214 | 208 |
| prime1000 | 154 | 168 | 195 | 160 | 174 | 201 |
| ektar | 160 | 173 | 203 | 167 | 178 | 202 |
| trix | 128 | 146 | 169 | 130 | 155 | 199 |
| cinestill | 119 | 136 | 153 | 119 | 144 | 196 |
| ektar_lab | 187 | 195 | 223 | 196 | 197 | 206 |
| turquoise_lab | 198 | 200 | 242 | 223 | 200 | 199 |
| purple_lab | 176 | 184 | 229 | 192 | 185 | 200 |
| metropolis_lab | 192 | 196 | 235 | 208 | 197 | 202 |
| cinestill_print | 123 | 138 | 158 | 130 | 142 | 187 |
| imax_500t_30 | 158 | 171 | 193 | 161 | 176 | 202 |
| imax_500t_40 | 158 | 171 | 193 | 161 | 176 | 202 |
| imax_500t_50 | 158 | 171 | 193 | 161 | 176 | 202 |
| imax_500t_80 | 158 | 171 | 193 | 161 | 176 | 202 |
| imax_250d_30 | 168 | 179 | 204 | 173 | 184 | 203 |
| imax_250d_40 | 168 | 179 | 204 | 173 | 184 | 203 |
| imax_250d_50 | 168 | 179 | 204 | 173 | 184 | 203 |
| imax_250d_80 | 168 | 179 | 204 | 173 | 184 | 203 |
| imax_50d_30 | 167 | 179 | 204 | 173 | 184 | 203 |
| imax_50d_40 | 167 | 179 | 204 | 173 | 184 | 203 |
| imax_50d_50 | 167 | 179 | 204 | 173 | 184 | 203 |
| imax_50d_80 | 167 | 179 | 204 | 173 | 184 | 203 |
| imax_doublex_30 | 153 | 167 | 200 | 160 | 173 | 201 |
| imax_doublex_40 | 153 | 167 | 200 | 160 | 173 | 201 |
| imax_doublex_50 | 153 | 167 | 200 | 160 | 173 | 201 |
| imax_doublex_80 | 153 | 167 | 200 | 160 | 173 | 201 |
| acros_100_ii | 130 | 149 | 175 | 131 | 158 | 199 |
| aerochrome_1443 | 3 dark | 14 dark | 39 dark | 15 dark | 21 dark | 41 dark |
| ektachrome_e100 | 87 | 105 | 165 | 132 | 112 | 174 |
| ektachrome_eir | 7 dark | 18 dark | 43 dark | 16 dark | 24 dark | 41 dark |
| fomapan_100 | 131 | 151 | 199 | 138 | 156 | 198 |
| fomapan_400 | 131 | 150 | 198 | 138 | 156 | 198 |
| fujicolor_c200 | 196 | 202 | 231 | 207 | 203 | 206 |
| fujifilm_200 | 191 | 198 | 228 | 202 | 200 | 206 |
| gold_200 | 140 | 156 | 182 | 145 | 163 | 200 |
| hie | 131 | 151 | 188 | 134 | 158 | 182 |
| ilford_delta_100 | 129 | 149 | 180 | 133 | 159 | 200 |
| ilford_delta_3200 | 128 | 144 | 170 | 130 | 151 | 197 |
| ilford_delta_400 | 129 | 148 | 181 | 133 | 157 | 199 |
| ilford_fp4_plus | 129 | 149 | 183 | 133 | 158 | 199 |
| ilford_hp5_plus | 128 | 147 | 175 | 131 | 156 | 200 |
| ilford_pan_f_plus | 131 | 153 | 189 | 133 | 160 | 197 |
| ilford_sfx_200 | 129 | 149 | 181 | 133 | 157 | 199 |
| ilford_xp2_super | 127 | 146 | 175 | 131 | 152 | 197 |
| kodachrome_25 | 87 | 104 | 163 | 133 | 111 | 166 |
| phoenix_200 | 137 | 151 | 223 | 141 | 153 | 200 |
| phoenix_ii_200 | 137 | 155 | 211 | 141 | 158 | 201 |
| portra_160 | 142 | 158 | 182 | 146 | 165 | 200 |
| portra_800 | 129 | 146 | 167 | 131 | 154 | 198 |
| pro_400h | 99 | 119 | 134 | 97 | 129 | 193 |
| provia_100f | 86 | 105 | 169 | 134 | 114 | 177 |
| rollei_infrared_400 | 128 | 147 | 175 | 131 | 156 | 200 |
| superia_xtra_400 | 185 | 193 | 226 | 196 | 195 | 204 |
| tmax_100 | 129 | 147 | 180 | 133 | 155 | 198 |
| tmax_400 | 129 | 149 | 176 | 131 | 158 | 201 |
| tmax_p3200 | 128 | 145 | 168 | 130 | 153 | 198 |
| ultramax_400 | 150 | 165 | 190 | 155 | 171 | 201 |
| velvia_100 | 81 | 101 | 169 | 132 | 110 | 171 |
| vision3_200t_remjet | 169 | 180 | 206 | 175 | 185 | 203 |
| vision3_250d_remjet | 168 | 179 | 204 | 173 | 184 | 203 |
| vision3_500t_remjet | 156 | 169 | 193 | 161 | 175 | 202 |
| vision3_50d_remjet | 167 | 179 | 204 | 173 | 184 | 203 |
| velvia_50 | 89 | 107 | 168 | 132 | 116 | 170 |
| kodachrome_64 | 91 | 108 | 167 | 136 | 115 | 167 |
| ilford_ortho_plus | 129 | 148 | 176 | 131 | 157 | 197 |
| tech_pan | 127 | 148 | 172 | 132 | 159 | 195 |
| iiia_j | 145 | 152 | 238 | 148 | 153 | 198 |
| iiia_f | 145 | 152 | 238 | 148 | 153 | 198 |
| tp4415 | 154 | 152 | 244 | 157 | 152 | 198 |
| poss_o | 145 | 152 | 238 | 148 | 153 | 198 |
| poss_e | 145 | 152 | 238 | 148 | 153 | 198 |
| harman_red | 169 | 174 | 231 | 189 | 175 | 199 |
| purple | 140 | 156 | 182 | 145 | 163 | 200 |
| metropolis | 140 | 156 | 182 | 145 | 163 | 200 |
| turquoise | 140 | 156 | 182 | 145 | 163 | 200 |
| switch_azure | 137 | 155 | 211 | 141 | 158 | 201 |
| pro_160ns | 158 | 171 | 199 | 164 | 177 | 202 |
| superia_200 | 213 | 215 | 241 | 228 | 216 | 207 |
| natura_1600 | 117 | 138 | 165 | 118 | 149 | 199 |
| fomapan_200 | 132 | 151 | 201 | 139 | 156 | 198 |
| cinestill_50d | 167 | 178 | 204 | 173 | 183 | 204 |
| eterna_250d | 151 | 164 | 191 | 155 | 170 | 199 |
| eterna_500t | 119 | 137 | 157 | 120 | 145 | 194 |
| eterna_vivid_500 | 126 | 144 | 169 | 129 | 152 | 196 |
| agfa_apx_100 | 130 | 150 | 182 | 133 | 159 | 200 |
| agfa_apx_400 | 129 | 148 | 173 | 130 | 157 | 200 |
| agfa_vista_200 | 210 | 212 | 240 | 225 | 212 | 206 |
| agfa_vista_400 | 200 | 204 | 236 | 213 | 205 | 204 |
| vista_plus_200 | 202 | 206 | 234 | 212 | 207 | 207 |
| vista_plus_400 | 186 | 194 | 226 | 197 | 196 | 204 |
| pro_image_100 | 206 | 210 | 236 | 217 | 211 | 207 |
| polaroid_665_negative | 126 | 142 | 169 | 131 | 147 | 179 |
| polaroid_55_negative | 130 | 121 | 190 | 135 | 158 | 184 |
| fp100c_negative | 211 | 213 | 236 | 225 | 213 | 194 |
