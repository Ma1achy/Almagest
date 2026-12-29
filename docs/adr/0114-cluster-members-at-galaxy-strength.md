# 0114. Cluster members at galaxy strength

Status: Proposed

## Context

v21's cluster lens gives each member galaxy an Einstein-like strength of 0.07–0.24 of the cluster's θE, so a handful of members rival the cluster itself. In a real cluster the members are a few percent of it: they perturb arcs locally and the smooth halo does the bending.

## Decision

A flag `lensAuto` ("Cluster members at galaxy strength", 0 in the core, 1 on the page) draws the member strength as 0.02–0.07 of θE, with the same draw in the same order, so flag 0 is v21's lens bit for bit. Both engines take the halos from `lensHalos`, so no shader changes.

## Not done

Ring radius on the lens presets (pinned to v21 by the presets test; wants page overrides), quasar flux ratios and flare range, more than two images per source and a higher magnification cap.
