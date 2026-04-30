import {
  attendanceAPI,
  cameraAPI,
  dailyReportAPI,
  deptAPI,
  employeeAPI,
  leaveAPI,
  overtimeAPI,
  shiftAPI,
} from '../data/localStore';

export {
  attendanceAPI,
  cameraAPI,
  dailyReportAPI,
  deptAPI,
  employeeAPI,
  leaveAPI,
  overtimeAPI,
  shiftAPI,
};

export function saveBlob(blob, name) {
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = u;
  a.download = name;
  a.click();
  URL.revokeObjectURL(u);
}
