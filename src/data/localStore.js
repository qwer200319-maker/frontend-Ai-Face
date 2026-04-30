const LATENCY_MS = 120;

const dayKey = (value = new Date()) => new Date(value).toISOString().slice(0, 10);

let nextId = 1;
const makeId = () => nextId++;

const wait = (value, ms = LATENCY_MS) =>
  new Promise((resolve) => setTimeout(() => resolve({ data: value }), ms));

const fail = (data, ms = LATENCY_MS) =>
  new Promise((_, reject) => setTimeout(() => reject({ response: { data } }), ms));

const calcDurationHours = (startTime, endTime, isOvernight) => {
  const [startHour, startMinute] = startTime.split(':').map(Number);
  const [endHour, endMinute] = endTime.split(':').map(Number);
  let minutes = endHour * 60 + endMinute - (startHour * 60 + startMinute);
  if (minutes <= 0 || isOvernight) {
    minutes += 1440;
  }
  return Number((minutes / 60).toFixed(2));
};

let departments = [];
let shifts = [];
let employees = [];
let cameras = [];
let overtimeRecords = [];
let attendanceEvents = [];

const normalizeSearch = (value) => String(value || '').trim().toLowerCase();

const getDepartment = (id) => departments.find((department) => String(department.id) === String(id));
const getShift = (id) => shifts.find((shift) => String(shift.id) === String(id));

const buildEmployee = (employee) => {
  const department = getDepartment(employee.department);
  const shift = getShift(employee.shift);
  return {
    ...employee,
    department_name: department?.name || '',
    shift_name: shift?.name || '',
    hourly_rate: Number(employee.hourly_rate || 0),
    face_count: Number(employee.face_count || 0),
    has_face: Number(employee.face_count || 0) > 0,
  };
};

const filterEmployees = (params = {}) => {
  const query = normalizeSearch(params.search);
  if (!query) {
    return employees.slice();
  }
  return employees.filter((employee) => {
    const name = normalizeSearch(employee.name);
    const employeeId = normalizeSearch(employee.employee_id);
    return name.includes(query) || employeeId.includes(query);
  });
};

const getEventsOnDate = (date) =>
  attendanceEvents.filter((event) => dayKey(event.timestamp) === date);

const buildDailyRecord = (employee, date) => {
  const events = getEventsOnDate(date)
    .filter((event) => !event.is_unknown && event.employee_id === employee.employee_id)
    .sort((left, right) => new Date(left.timestamp) - new Date(right.timestamp));
  const checkIn = events.find((event) => event.status === 'check_in');
  const checkOut = [...events].reverse().find((event) => event.status === 'check_out');
  const shift = getShift(employee.shift);
  const breakHours =
    checkIn && checkOut && shift?.break_start && shift?.break_end ? 1 : 0;
  const netHours = checkOut?.work_hours || 0;
  const otHours = Math.max(0, Number((netHours - (shift?.duration_hours || 0)).toFixed(2)));
  let status = 'absent';
  if (checkIn && !checkOut) {
    status = 'present_no_out';
  } else if (checkIn && otHours > 0) {
    status = 'overtime';
  } else if (checkIn) {
    status = 'present';
  }

  return {
    employee_id: employee.employee_id,
    name: employee.name,
    name_kh: employee.name_kh,
    department: employee.department_name,
    shift_name: employee.shift_name,
    check_in_time: checkIn ? new Date(checkIn.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—',
    check_out_time: checkOut ? new Date(checkOut.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—',
    net_hours: checkOut ? Number(netHours.toFixed(2)) : 0,
    break_hours: breakHours,
    ot_hours: Number(otHours.toFixed(2)),
    is_late: Boolean(checkIn?.is_late),
    late_minutes: checkIn?.late_minutes || 0,
    status,
  };
};

const buildDailyReport = (date, departmentId) => {
  const scopedEmployees = employees.filter((employee) =>
    !departmentId || String(employee.department) === String(departmentId)
  );
  const records = scopedEmployees.map((employee) => buildDailyRecord(employee, date));
  const present = records.filter((record) => record.status !== 'absent').length;
  const absent = records.filter((record) => record.status === 'absent').length;
  const late = records.filter((record) => record.is_late).length;
  return {
    count: records.length,
    present,
    absent,
    late,
    records,
  };
};

const buildTodaySummary = () => {
  const report = buildDailyReport(dayKey());
  const unknownDetections = getEventsOnDate(dayKey()).filter((event) => event.is_unknown).length;
  return {
    total_employees: employees.length,
    present: report.present,
    late: report.late,
    absent: report.absent,
    on_time: Math.max(0, report.present - report.late),
    unknown_detections: unknownDetections,
    attendance_rate: Number(((report.present / Math.max(1, employees.length)) * 100).toFixed(1)),
  };
};

const buildShiftSummary = () =>
  shifts.map((shift) => {
    const assignedEmployees = employees.filter((employee) => String(employee.shift) === String(shift.id));
    const report = buildDailyReport(dayKey());
    const present = report.records.filter(
      (record) => record.shift_name === shift.name && record.status !== 'absent'
    ).length;
    return {
      shift_id: shift.id,
      shift_name: shift.name,
      start_time: shift.start_time,
      end_time: shift.end_time,
      color: shift.color,
      total: assignedEmployees.length,
      present,
      absent: Math.max(0, assignedEmployees.length - present),
    };
  });

const attendanceRange = (params = {}) => {
  const from = params.timestamp__date__gte;
  const to = params.timestamp__date__lte;
  return attendanceEvents.filter((event) => {
    const date = dayKey(event.timestamp);
    if (from && date < from) {
      return false;
    }
    if (to && date > to) {
      return false;
    }
    return true;
  });
};

const makeExportBlob = (title, rows) =>
  new Blob([`${title}\n\n`, rows.join('\n')], {
    type: 'text/plain;charset=utf-8',
  });

const getEmployeeById = (id) => employees.find((employee) => String(employee.id) === String(id));
const getEmployeeByCode = (employeeId) =>
  employees.find((employee) => normalizeSearch(employee.employee_id) === normalizeSearch(employeeId));

export const deptAPI = {
  list: () => wait(departments.slice()),
  create: async (payload) => {
    const department = { id: makeId(), name: payload.name };
    departments = [...departments, department];
    return wait(department);
  },
};

export const shiftAPI = {
  list: () => wait(shifts.slice()),
  create: async (payload) => {
    const shift = {
      ...payload,
      id: makeId(),
      duration_hours: calcDurationHours(payload.start_time, payload.end_time, payload.is_overnight),
    };
    shifts = [...shifts, shift];
    return wait(shift);
  },
  update: async (id, payload) => {
    const target = shifts.find((shift) => String(shift.id) === String(id));
    if (!target) {
      return fail({ detail: 'Shift not found' });
    }
    Object.assign(target, payload, {
      duration_hours: calcDurationHours(
        payload.start_time || target.start_time,
        payload.end_time || target.end_time,
        payload.is_overnight ?? target.is_overnight
      ),
    });
    return wait(target);
  },
  delete: async (id) => {
    shifts = shifts.filter((shift) => String(shift.id) !== String(id));
    return wait({ success: true });
  },
};

export const employeeAPI = {
  list: (params) => wait(filterEmployees(params)),
  create: async (payload) => {
    if (employees.some((employee) => normalizeSearch(employee.employee_id) === normalizeSearch(payload.employee_id))) {
      return fail({ employee_id: ['Employee ID already exists'] });
    }
    const employee = buildEmployee({
      id: makeId(),
      employee_id: payload.employee_id,
      name: payload.name,
      name_kh: payload.name_kh || '',
      department: payload.department ? Number(payload.department) : '',
      shift: payload.shift ? Number(payload.shift) : '',
      position: payload.position || '',
      phone: payload.phone || '',
      email: payload.email || '',
      hourly_rate: Number(payload.hourly_rate || 0),
      face_count: 0,
    });
    employees = [employee, ...employees];
    return wait(employee);
  },
  update: async (id, payload) => {
    const target = getEmployeeById(id);
    if (!target) {
      return fail({ detail: 'Employee not found' });
    }
    Object.assign(
      target,
      buildEmployee({
        ...target,
        ...payload,
        department: payload.department ? Number(payload.department) : target.department,
        shift: payload.shift ? Number(payload.shift) : target.shift,
      })
    );
    return wait(target);
  },
  delete: async (id) => {
    employees = employees.filter((employee) => String(employee.id) !== String(id));
    return wait({ success: true });
  },
  registerFace: async (id) => {
    const employee = getEmployeeById(id);
    if (!employee) {
      return fail({ error: 'Employee not found' });
    }
    employee.face_count = Math.min(5, Number(employee.face_count || 0) + 1);
    employee.has_face = employee.face_count > 0;
    return wait({ face_count: employee.face_count, max_angles: 5 });
  },
  clearFace: async (id) => {
    const employee = getEmployeeById(id);
    if (!employee) {
      return fail({ detail: 'Employee not found' });
    }
    employee.face_count = 0;
    employee.has_face = false;
    return wait({ success: true });
  },
  stats: () => {
    const faceRegistered = employees.filter((employee) => employee.has_face).length;
    return wait({
      total: employees.length,
      face_registered: faceRegistered,
      not_registered: employees.length - faceRegistered,
    });
  },
  mobileInfo: async (employeeId) => {
    const employee = getEmployeeByCode(employeeId);
    if (!employee) {
      return fail({ detail: 'Employee not found' });
    }
    const currentMonth = String(new Date().getMonth() + 1).padStart(2, '0');
    const currentYear = String(new Date().getFullYear());
    const monthlyOtHours = overtimeRecords
      .filter(
        (record) =>
          record.employee_id === employee.employee_id &&
          record.status === 'approved' &&
          record.date.startsWith(`${currentYear}-${currentMonth}`)
      )
      .reduce((total, record) => total + Number(record.ot_hours || 0), 0);
    return wait({
      employee,
      today_records: getEventsOnDate(dayKey()).filter(
        (event) => !event.is_unknown && event.employee_id === employee.employee_id
      ),
      monthly_ot_hours: Number(monthlyOtHours.toFixed(2)),
    });
  },
};

export const attendanceAPI = {
  todaySummary: () => wait(buildTodaySummary()),
  liveFeed: () => wait(attendanceEvents.slice(0, 20)),
  shiftSummary: () => wait(buildShiftSummary()),
  list: (params) => wait(attendanceRange(params)),
  exportExcel: (dateFrom, dateTo) =>
    wait(
      makeExportBlob(
        'Attendance export',
        attendanceRange({
          timestamp__date__gte: dateFrom,
          timestamp__date__lte: dateTo,
        }).map(
          (record) =>
            `${dayKey(record.timestamp)} ${new Date(record.timestamp).toLocaleTimeString()} | ${record.employee_id || 'UNKNOWN'} | ${record.status}`
        )
      )
    ),
  exportPDF: (dateFrom, dateTo) =>
    wait(
      makeExportBlob(
        'Attendance export',
        attendanceRange({
          timestamp__date__gte: dateFrom,
          timestamp__date__lte: dateTo,
        }).map(
          (record) =>
            `${dayKey(record.timestamp)} ${new Date(record.timestamp).toLocaleTimeString()} | ${record.employee_id || 'UNKNOWN'} | ${record.status}`
        )
      )
    ),
};

export const overtimeAPI = {
  list: (params = {}) => {
    const month = String(params.date__month || '').padStart(2, '0');
    const year = String(params.date__year || '');
    const rows = overtimeRecords.filter((record) => {
      if (month && !record.date.startsWith(`${year}-${month}`)) {
        return false;
      }
      if (year && !record.date.startsWith(`${year}-`)) {
        return false;
      }
      return true;
    });
    return wait(rows);
  },
  create: async (payload) => {
    const record = {
      id: makeId(),
      ...payload,
      ot_hours: Number(payload.ot_hours || 0),
      ot_rate: Number(payload.ot_rate || 1.5),
      ot_pay: Number(payload.ot_pay || 0),
      status: payload.status || 'pending',
    };
    overtimeRecords = [record, ...overtimeRecords];
    return wait(record);
  },
  update: async (id, payload) => {
    const target = overtimeRecords.find((record) => String(record.id) === String(id));
    if (!target) {
      return fail({ detail: 'Overtime record not found' });
    }
    Object.assign(target, payload);
    return wait(target);
  },
  approve: async (id) => {
    const target = overtimeRecords.find((record) => String(record.id) === String(id));
    if (!target) {
      return fail({ detail: 'Overtime record not found' });
    }
    target.status = 'approved';
    return wait(target);
  },
  reject: async (id) => {
    const target = overtimeRecords.find((record) => String(record.id) === String(id));
    if (!target) {
      return fail({ detail: 'Overtime record not found' });
    }
    target.status = 'rejected';
    return wait(target);
  },
  summary: (month, year) => {
    const monthRows = overtimeRecords.filter((record) =>
      record.date.startsWith(`${year}-${String(month).padStart(2, '0')}`)
    );
    return wait({
      total_records: monthRows.length,
      total_ot_hours: Number(monthRows.reduce((total, record) => total + record.ot_hours, 0).toFixed(2)),
      total_ot_pay: Number(monthRows.reduce((total, record) => total + record.ot_pay, 0).toFixed(2)),
    });
  },
  exportExcel: (month, year) =>
    wait(
      makeExportBlob(
        'Overtime export',
        overtimeRecords
          .filter((record) => record.date.startsWith(`${year}-${String(month).padStart(2, '0')}`))
          .map((record) => `${record.date} | ${record.employee_id} | ${record.ot_hours}h | ${record.status}`)
      )
    ),
};

export const leaveAPI = {
  list: () => wait([]),
  create: () => wait({ success: true }),
  approve: () => wait({ success: true }),
  reject: () => wait({ success: true }),
};

export const cameraAPI = {
  list: () => wait(cameras.slice()),
  create: async (payload) => {
    if (cameras.some((camera) => normalizeSearch(camera.camera_id) === normalizeSearch(payload.camera_id))) {
      return fail({ detail: 'Camera ID already exists' });
    }
    const camera = {
      id: makeId(),
      camera_id: payload.camera_id,
      name: payload.name,
      location: payload.location,
      source_type: payload.source_type || 'webcam',
      stream_url: payload.stream_url || '',
      rtsp_fps: Number(payload.rtsp_fps || 0),
      rtsp_quality: Number(payload.rtsp_quality || 0),
      is_active: true,
    };
    cameras = [camera, ...cameras];
    return wait(camera);
  },
  delete: async (id) => {
    cameras = cameras.filter((camera) => String(camera.id) !== String(id));
    return wait({ success: true });
  },
};

export const dailyReportAPI = {
  json: (date, departmentId) => wait(buildDailyReport(date, departmentId)),
  excel: (date, departmentId) =>
    wait(
      makeExportBlob(
        'Daily report export',
        buildDailyReport(date, departmentId).records.map(
          (record) =>
            `${record.employee_id} | ${record.name} | IN ${record.check_in_time} | OUT ${record.check_out_time} | ${record.status}`
        )
      )
    ),
  pdf: (date, departmentId) =>
    wait(
      makeExportBlob(
        'Daily report export',
        buildDailyReport(date, departmentId).records.map(
          (record) =>
            `${record.employee_id} | ${record.name} | IN ${record.check_in_time} | OUT ${record.check_out_time} | ${record.status}`
        )
      )
    ),
};
