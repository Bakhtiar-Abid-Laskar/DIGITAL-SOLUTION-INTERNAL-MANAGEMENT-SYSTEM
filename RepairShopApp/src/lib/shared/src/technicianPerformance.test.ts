import {
  computeTechnicianScore,
  selectTopTechnician,
  computeFeedbackCompletionRate,
  type TechnicianPerformanceRow,
} from './technicianPerformance';

describe('Technician Performance Scoring & Ranking (@repairshop/shared)', () => {
  it('computes (avg / 5) * 100 score accurately', () => {
    expect(computeTechnicianScore(5)).toBe(100);
    expect(computeTechnicianScore(4.5)).toBe(90);
    expect(computeTechnicianScore(3.75)).toBe(75);
    expect(computeTechnicianScore(0)).toBe(0);
    expect(computeTechnicianScore(-1)).toBe(0);
  });

  it('requires minimum review threshold (default 5) so 1-review 5.0 cannot outrank qualified technicians', () => {
    const base: Omit<TechnicianPerformanceRow, 'technician_id' | 'name' | 'review_count' | 'avg_technician_rating' | 'performance_score' | 'qualified'> = {
      avg_experience_rating: 4.5,
      low_rating_count: 0,
      star_1: 0,
      star_2: 0,
      star_3: 0,
      star_4: 0,
      star_5: 0,
      completed_jobs: 10,
      feedback_count: 5,
    };

    const rows: TechnicianPerformanceRow[] = [
      { ...base, technician_id: 't1', name: 'Newbie', review_count: 1, avg_technician_rating: 5.0, performance_score: 100, qualified: false },
      { ...base, technician_id: 't2', name: 'Veteran', review_count: 12, avg_technician_rating: 4.6, performance_score: 92, qualified: true },
      { ...base, technician_id: 't3', name: 'Senior', review_count: 6, avg_technician_rating: 4.8, performance_score: 96, qualified: true },
    ];

    const top = selectTopTechnician(rows, 5);
    expect(top?.name).toBe('Senior');

    // When nobody reaches threshold, returns null
    expect(selectTopTechnician([rows[0]], 5)).toBeNull();
  });

  it('computes feedback completion rate safely', () => {
    expect(computeFeedbackCompletionRate(0, 0)).toBe(0);
    expect(computeFeedbackCompletionRate(20, 11)).toBe(55);
  });
});
