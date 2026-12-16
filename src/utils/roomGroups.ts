import type { Device, Room } from '@/types/types';

/**
 * One block of the room breakdown: an assigned room, or the catch-all block that holds every device
 * whose room_id is null or points at a room that no longer exists.
 */
export interface RoomGroup {
  /** Room id, or null for the catch-all block. */
  id: string | null;
  /** Name to print as the block heading. */
  name: string;
  devices: Device[];
  /** True for the catch-all block, so a renderer can style it differently. */
  isUnassigned: boolean;
}

export const UNASSIGNED_GROUP_NAME = 'Not assigned to a room';

/**
 * Group the quotation's devices for the room-by-room breakdown.
 *
 * Assigned rooms come first, in the order the rooms were given. Any device that matches no room - a
 * device added with no room at all, or one whose room was deleted - comes last in a single
 * "Not assigned to a room" block.
 *
 * Every device lands in exactly one block. The old code looped over rooms and filtered devices by
 * room_id, so a device with no room was silently missing from the breakdown while still counting in
 * the device-type summary and the grand total. That is what made the two halves of a quotation
 * disagree.
 */
export function groupDevicesByRoom(devices: Device[], rooms: Room[]): RoomGroup[] {
  const byRoom = new Map<string, Device[]>();
  for (const room of rooms) {
    if (!byRoom.has(room.id)) byRoom.set(room.id, []);
  }

  const unassigned: Device[] = [];
  for (const device of devices) {
    const bucket = device.room_id ? byRoom.get(device.room_id) : undefined;
    if (bucket) bucket.push(device);
    else unassigned.push(device);
  }

  const groups: RoomGroup[] = [];
  for (const room of rooms) {
    const roomDevices = byRoom.get(room.id) ?? [];
    if (roomDevices.length === 0) continue;
    groups.push({ id: room.id, name: room.name, devices: roomDevices, isUnassigned: false });
  }

  if (unassigned.length > 0) {
    groups.push({
      id: null,
      name: UNASSIGNED_GROUP_NAME,
      devices: unassigned,
      isUnassigned: true,
    });
  }

  return groups;
}
