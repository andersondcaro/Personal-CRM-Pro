import React, { useMemo } from 'react';
import { CalendarDays } from 'lucide-react';
import { Student } from '../types';

interface ScheduleViewProps {
  students: Student[];
}

const ScheduleView: React.FC<ScheduleViewProps> = ({ students }) => {
  const availabilityMatrix = useMemo(() => {
    const days = [
      { id: 1, name: 'Seg' },
      { id: 2, name: 'Ter' },
      { id: 3, name: 'Qua' },
      { id: 4, name: 'Qui' },
      { id: 5, name: 'Sex' },
    ];

    let minHour = 6;
    let maxHour = 20;
    const timeSlots = new Set<string>();
    const customHours = new Set<number>();

    students
      .filter((s) => !s.isPaused)
      .forEach((s) => {
        if (s.scheduleTime) {
          const [hStr, mStr] = s.scheduleTime.split(':');
          const hour = parseInt(hStr, 10);
          const minute = parseInt(mStr || '0', 10);

          if (!isNaN(hour)) {
            if (hour > 20 || (hour === 20 && minute > 45)) {
              return;
            }
            if (hour < minHour) minHour = hour;
            if (hour > maxHour) maxHour = hour;
            customHours.add(hour);
          }
          timeSlots.add(s.scheduleTime);
        }
      });

    for (let h = minHour; h <= maxHour; h++) {
      if (!customHours.has(h)) {
        timeSlots.add(`${h.toString().padStart(2, '0')}:00`);
      }
    }

    const hours = Array.from(timeSlots)
      .sort((a, b) => {
        const [hA, mA] = a.split(':').map(Number);
        const [hB, mB] = b.split(':').map(Number);
        if (hA !== hB) return hA - hB;
        return (mA || 0) - (mB || 0);
      })
      .filter((time) => {
        const [h, m] = time.split(':').map(Number);
        return h < 20 || (h === 20 && (m || 0) <= 45);
      });

    const matrix: Record<string, Record<number, string | null>> = {};
    hours.forEach((h) => {
      matrix[h] = {};
      days.forEach((d) => {
        matrix[h][d.id] = null;
      });
    });

    students
      .filter((s) => !s.isPaused)
      .forEach((s) => {
        if (s.scheduleTime && s.trainingDays && s.trainingDays.length > 0) {
          const hourKey = s.scheduleTime;
          if (matrix[hourKey]) {
            s.trainingDays.forEach((day) => {
              if (day >= 1 && day <= 5) {
                const firstName = s.name.split(' ')[0];
                if (matrix[hourKey][day]) {
                  matrix[hourKey][day] += `, ${firstName}`;
                } else {
                  matrix[hourKey][day] = firstName;
                }
              }
            });
          }
        }
      });

    return { days, hours, matrix };
  }, [students]);

  return (
    <div className="p-4 sm:p-6 max-w-5xl mx-auto">
      <section className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h2 className="font-bold text-slate-900 text-lg flex items-center gap-2">
            <CalendarDays size={20} className="text-emerald-600 shrink-0" />
            Grade de horários (Seg – Sex)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Horários ocupados e janelas disponíveis na semana
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[560px] tabular-nums">
            <thead>
              <tr className="bg-slate-50 text-slate-500 text-xs border-b border-slate-100">
                <th className="py-2.5 px-3 text-center border-r border-slate-100 w-20 font-semibold">
                  Hora
                </th>
                {availabilityMatrix.days.map((d) => (
                  <th
                    key={d.id}
                    className="py-2.5 px-3 text-center border-r border-slate-100 last:border-r-0 font-semibold"
                  >
                    {d.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {availabilityMatrix.hours.map((hour) => (
                <tr key={hour} className="border-b border-slate-100 last:border-0">
                  <td className="py-2 px-3 text-center font-semibold text-xs text-slate-600 border-r border-slate-100 bg-slate-50/70">
                    {hour}
                  </td>
                  {availabilityMatrix.days.map((day) => {
                    const studentName = availabilityMatrix.matrix[hour][day.id];
                    return (
                      <td
                        key={day.id}
                        className="p-1.5 border-r border-slate-100 last:border-r-0 text-center"
                      >
                        {studentName ? (
                          <div
                            className="bg-slate-100 text-slate-800 text-xs font-medium py-1 px-2 rounded-md truncate max-w-[110px] mx-auto"
                            title={studentName}
                          >
                            {studentName}
                          </div>
                        ) : (
                          <span className="text-emerald-600 text-xs font-medium">Livre</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

export default ScheduleView;
