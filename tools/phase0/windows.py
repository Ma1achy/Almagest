# Windows exclude the SGA centres plus at least 1.5 optical radii.
# Each brick belongs to a single grouped fold. Separate large and small fields.
WINDOWS = {
    413083: (1300, 100, 3500, 3500),
    332761: (100, 100, 2800, 3500),
    61736: (800, 100, 3500, 3500),
    430092: (100, 100, 2600, 3500),
    546209: (750, 100, 3500, 3500),
    345648: (100, 100, 3500, 2400),
    260635: (100, 1500, 3500, 3500),
    649373: (100, 100, 3500, 1800),
    674606: (100, 100, 2100, 3500),
    234733: (100, 1200, 3500, 3500),
}


# Assign entire bricks to folds before measuring their sky.
BRICKS = (
    (413083, 345648),
    (430092, 674606),
    (546209, 260635),
    (332761, 649373),
    (61736, 234733),
)
