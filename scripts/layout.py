"""Curb layout ranges measured on SF's 2025 orthophotos, reviewed December 2026.

Use distance in metres from the north or west end of the street centerline.
Only adjust complete, otherwise eligible zones. See docs/layout.md.
"""
import math

# Street CNN, side(s) and extent along the block. A missing range means
# the whole side. Split ranges at transitions to parallel parking.
ROWS = {
    '2108000': {'East': (31, 126), 'West': (6, 100)},  # Alabama, 15th to 16th
    '2109000': {'East': (19, 124)},
    '2110000': {'East': (14, 41), 'West': None},
    '2111000': {'East': None, 'West': None},
    '2112000': {'East': None, 'West': (22, 120)},
    '5617000': {'East': None},  # Florida, Division to Alameda
    '5618000': {'East': (15, 42)},
    '5620000': {'East': (101, 133)},
    '5621000': {'West': (90, 128)},
    '5622000': {'East': None},
    '5623000': {'West': None, 'East': (110, 132)},
    '5624000': {'West': None, 'East': None},
    '12681000': {'West': (9, 54)},  # Treat
    '3310002': {'West': (35, 76)},  # Bryant
    '3311000': {'East': (100, 155)},
    '3312000': {'East': (14, 61)},
    '6756000': {'East': (16, 90)},  # Harrison
    '6757000': {'West': (23, 96)},
    '13766000': {'East': (56, 111)},  # York
    '13767000': {'West': None},
    '13768000': {'West': None},
    '6649000': {'East': None},  # Hampshire
    '6650000': {'East': None, 'West': None},
    '6651000': {'West': None},
    '6652000': {'West': None},
    '13037000': {'West': None},  # Utah
    '13039000': {'West': None},
    '13040000': {'West': None},
    '1178000': {'North': (21, 80)},  # 22nd
    '11352000': {'West': None, 'East': None},  # San Bruno
    '11356000': {'East': None},
    '11357000': {'East': None, 'West': None},
    '13213000': {'West': None},  # Vermont
    '13214000': {'West': None},
    '13215000': {'West': None, 'East': None},
}
DIAGONAL = {'6755000': {'East': (67, 167)}}  # Harrison, 22nd to 23rd


def layout(cnn, side, road, points):
    for kind, inventory in [('perpendicular', ROWS), ('diagonal', DIAGONAL)]:
        if side not in inventory.get(cnn, {}):
            continue
        bounds = inventory[cnn][side]
        if bounds:
            axis = 1 if side in ('East', 'West') else 0
            a, b = sorted((road[0], road[-1]), key=lambda p: p[axis])
            length = math.dist(a, b)
            if not length:
                continue
            offsets = [sum((p[i]-a[i]) * (b[i]-a[i]) for i in (0, 1)) / length for p in points]
            if min(offsets) < bounds[0] or max(offsets) > bounds[1]:
                continue
        return kind
