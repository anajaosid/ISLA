// Pure docking predicates shared by BoatController and tests.
export const TIE_MAX_DIST = 6.5;     // metres from boat centre to mooring point
export const TIE_MAX_SPEED = 0.9;    // m/s

export function alignmentOf(boatYaw, dockDirectionYaw) {
  // 1 = perfectly aligned with the dock heading, 0 = perpendicular
  const d = Math.abs(Math.atan2(Math.sin(boatYaw - dockDirectionYaw), Math.cos(boatYaw - dockDirectionYaw)));
  return Math.cos(d);
}

export function canTieBoat({ distToMooring, speed, alignment }) {
  if (distToMooring > TIE_MAX_DIST) return { ok: false, reasonKey: 'too_far_dock' };
  if (Math.abs(speed) > TIE_MAX_SPEED) return { ok: false, reasonKey: 'too_fast' };
  if (alignment < 0.35) return { ok: false, reasonKey: 'bad_alignment' };
  return { ok: true };
}
