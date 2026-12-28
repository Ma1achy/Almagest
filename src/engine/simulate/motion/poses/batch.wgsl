// #import ../../../../makers/shared/motion/law.wgsl

@group(0) @binding(0) var<storage, read> motion_tasks: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> motion_joints_pool: array<vec4f>;

@compute @workgroup_size(64, 1, 1)
fn pose_many(@builtin(global_invocation_id) gid: vec3u) {
  let head0 = motion_tasks[0];
  let task_idx = gid.x;
  let total_tasks = u32(head0.z);
  if (task_idx >= total_tasks) {
    return;
  }
  let base = task_idx * 8u;
  let header = motion_tasks[base];
  let mode = i32(header.x + 0.5);
  let dst = u32(header.y + 0.5);

  if (mode == 0) {
    let t1 = motion_tasks[base + 1u];
    let t2 = motion_tasks[base + 2u];
    let t3 = motion_tasks[base + 3u];
    let t4 = motion_tasks[base + 4u];
    let t5 = motion_tasks[base + 5u];
    let t6 = motion_tasks[base + 6u];
    let t7 = motion_tasks[base + 7u];
    let posed = pose_limb_joints(
      t1.xyz,
      t2,
      t3.xyz,
      t4.xyz,
      t5.xyz,
      t6.xyz,
      t7.xyz,
      vec2f(t1.w, t3.w)
    );
    motion_joints_pool[dst] = vec4f(posed[0], posed[1], posed[2], posed[3]);
    motion_joints_pool[dst + 1u] = vec4f(posed[4], posed[5], posed[6], posed[7]);
    motion_joints_pool[dst + 2u] = vec4f(posed[8], posed[9], posed[10], posed[11]);
    motion_joints_pool[dst + 3u] = vec4f(posed[12], posed[13], posed[14], posed[15]);
  } else {
    let s1 = motion_tasks[base + 1u];
    let s2 = motion_tasks[base + 2u];
    let s3 = motion_tasks[base + 3u];
    let s4 = motion_tasks[base + 4u];
    let s5 = motion_tasks[base + 5u];
    let posed = pose_sway_joint(
      s1.xyz,
      s2.xyz,
      s1.w,
      s2.w,
      s3.xyz,
      s4.xyz,
      s3.w,
      s4.w,
      s5.x,
      s5.y,
      s5.z
    );
    motion_joints_pool[dst] = vec4f(posed[0], posed[1], posed[2], posed[3]);
    motion_joints_pool[dst + 1u] = vec4f(posed[4], posed[5], posed[6], posed[7]);
  }
}
