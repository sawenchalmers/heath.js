import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ResultsExplorerDialog } from '../ResultsExplorerDialog';
import type { DaylightRunSummary } from '../../../types/daylight';

const makeResult = (overrides: Partial<DaylightRunSummary> = {}): DaylightRunSummary => ({
  status: 'complete',
  sensorCount: 1,
  meanDF: 12,
  sda: 60,
  points: [{ x: 0, y: 0, z: 0, value: 12 }],
  sensorGrids: [{
    identifier: 'grid-floor-1',
    full_identifier: 'building-room-floor-1-grid',
    room_identifier: 'building-room-floor-1',
    floor_number: 1,
    start_sensor_index: 0,
    sensor_count: 1
  }],
  startedAt: '2025-01-01T00:00:00.000Z',
  ...overrides
});

describe('ResultsExplorerDialog', () => {
  it('closes on a press outside the dialog, but not inside it', () => {
    const handleClose = vi.fn();
    render(<ResultsExplorerDialog isOpen onClose={handleClose} buildingName="Building A" result={makeResult()} onApplyVisualization={() => undefined} />);
    fireEvent.mouseDown(screen.getByText('Building A'));
    expect(handleClose).not.toHaveBeenCalled();
    const backdrop = document.querySelector('.fixed.inset-0') as HTMLElement;
    fireEvent.mouseDown(backdrop);
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('renders a result selector when multiple results are available', () => {
    const handleSelect = vi.fn();

    render(
      <ResultsExplorerDialog
        isOpen
        onClose={() => undefined}
        buildingName="Building A"
        result={makeResult()}
        availableResults={[
          { id: 'building-a', name: 'Building A' },
          { id: 'building-b', name: 'Building B' }
        ]}
        selectedBuildingId="building-a"
        onSelectBuildingResult={handleSelect}
        onApplyVisualization={() => undefined}
      />
    );

    const selector = screen.getByRole('combobox', { name: /result building/i });
    expect(selector).toBeInTheDocument();

    fireEvent.change(selector, { target: { value: 'building-b' } });

    expect(handleSelect).toHaveBeenCalledWith('building-b');
  });

  it('shows only one sensor grid range at a time in the plan view', () => {
    const result = makeResult({
      sensorCount: 4,
      points: [
        { x: 0, y: 0.75, z: 0, value: 1 },
        { x: 1, y: 0.75, z: 0, value: 2 },
        { x: 0, y: 3.75, z: 0, value: 10 },
        { x: 1, y: 3.75, z: 0, value: 20 }
      ],
      sensorGrids: [
        {
          identifier: 'grid-floor-1',
          full_identifier: 'room-floor-1-grid',
          room_identifier: 'room-floor-1',
          floor_number: 1,
          start_sensor_index: 0,
          sensor_count: 2
        },
        {
          identifier: 'grid-floor-2',
          full_identifier: 'room-floor-2-grid',
          room_identifier: 'room-floor-2',
          floor_number: 2,
          start_sensor_index: 2,
          sensor_count: 2
        }
      ]
    });

    render(
      <ResultsExplorerDialog
        isOpen
        onClose={() => undefined}
        buildingName="Building A"
        result={result}
        onApplyVisualization={() => undefined}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /^daylight$/i }));
    expect(screen.getByText(/room range: 1\.00–2\.00%/i)).toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox', { name: /plan view floor/i }), {
      target: { value: '1' }
    });

    expect(screen.getByText(/room range: 10\.00–20\.00%/i)).toBeInTheDocument();
  });

  it("names the simulated building instead of showing another building's energy and embodied carbon", () => {
    const message = 'Energy was simulated for Building B, not for this building.';
    render(
      <ResultsExplorerDialog
        isOpen
        onClose={() => undefined}
        buildingName="Building A"
        result={makeResult()}
        energyResults={{ status: 'idle', emptyMessage: message }}
        onApplyVisualization={() => undefined}
      />
    );
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.getByText(`Embodied carbon is calculated with the energy simulation. ${message}`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^energy/i }));
    expect(screen.queryByText('Mean DF')).not.toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  describe('comparing with another design option (#184)', () => {
    const breakdown = (wall: number) => ({
      wall_gwp_kgco2e: wall, floor_gwp_kgco2e: 500, roof_gwp_kgco2e: 300, window_gwp_kgco2e: 200,
      total_gwp_kgco2e: wall + 1000, gwp_kgco2e_per_m2_floor: 10,
    });
    const energy = (total: number, wall: number) => ({
      status: 'complete' as const, heatingDemand: total - 5, coolingDemand: 5, totalEnergy: total,
      globalWarmingPotential: 10, embodiedCarbonBreakdown: breakdown(wall),
    });
    const options = [
      { id: 'b', name: 'Option B' },
      { id: 'c', name: 'Option C', unavailableReason: 'no results yet' },
    ];

    const renderComparing = (compared?: { daylight?: DaylightRunSummary }, extra: Record<string, unknown> = {}) => render(
      <ResultsExplorerDialog
        isOpen
        onClose={() => undefined}
        buildingName="Building A"
        result={makeResult()}
        energyResults={energy(45, 1200)}
        comparisonOptions={options}
        comparedOptionId={compared ? 'b' : null}
        onSelectComparedOption={() => undefined}
        compared={compared && { name: 'Option B', energy: energy(50, 900), ...compared }}
        currentOptionName="Option A"
        onApplyVisualization={() => undefined}
        {...extra}
      />
    );

    it('lists the other options, greying out those without results', () => {
      const handleSelect = vi.fn();
      renderComparing(undefined, { onSelectComparedOption: handleSelect });
      const select = screen.getByRole('combobox', { name: /compare with design option/i });
      expect(screen.getByRole('option', { name: 'Option C (no results yet)' })).toBeDisabled();
      fireEvent.change(select, { target: { value: 'b' } });
      expect(handleSelect).toHaveBeenCalledWith('b');
      fireEvent.change(select, { target: { value: '' } });
      expect(handleSelect).toHaveBeenCalledWith(null);
    });

    it("shows the other option's figures and the signed difference", () => {
      renderComparing({ daylight: makeResult({ sda: 55.5 }) });
      expect(screen.getAllByText('Option B:').length).toBeGreaterThan(0);
      expect(screen.getAllByTitle('Difference: Option B minus Option A').length).toBeGreaterThan(0);
      expect(screen.getByText((_, el) => el?.textContent === '55.5% (Δ −4.5)' && el.tagName === 'SPAN')).toBeInTheDocument();
      // Total energy: 45 here, 50 there.
      expect(screen.getAllByText((_, el) => el?.textContent === '50.0 (Δ +5.0)' && el.tagName === 'SPAN').length).toBeGreaterThan(0);
    });

    it.each([0, -57.6])('shows an embodied carbon of %s as a result', globalWarmingPotential => {
      renderComparing(undefined, { energyResults: { ...energy(45, 1200), globalWarmingPotential } });
      expect(screen.getByText(globalWarmingPotential.toFixed(1))).toBeInTheDocument();
    });

    it('says so when no construction has a GWP, instead of asking for a run', () => {
      renderComparing(undefined, { energyResults: { ...energy(45, 1200), globalWarmingPotential: undefined } });
      expect(screen.getByText(/None of the constructions have a GWP value/)).toBeInTheDocument();
    });

    it('draws both floor plans side by side', () => {
      renderComparing({ daylight: makeResult({ points: [{ x: 0, y: 0, z: 0, value: 3 }] }) });
      fireEvent.click(screen.getByRole('button', { name: /^daylight$/i }));
      expect(screen.getByText('Option A')).toBeInTheDocument();
      expect(screen.getByText(/room range: 3\.00–3\.00%/i)).toBeInTheDocument();
    });

    it('shows the Δ per sensor instead of the two plans when ticked, if both have their sensors in the same places', () => {
      // The open option's single sensor has DF 12 (makeResult); the compared one's, at the same place, 3.
      const { unmount } = renderComparing({ daylight: makeResult({ points: [{ x: 0, y: 0, z: 0, value: 3 }] }) });
      fireEvent.click(screen.getByRole('button', { name: /^daylight$/i }));
      expect(screen.queryByText('Δ: Option B − Option A')).toBeNull();
      fireEvent.click(screen.getByRole('checkbox', { name: /show δ/i }));
      expect(screen.getByText('Δ: Option B − Option A')).toBeInTheDocument();
      expect(screen.getByText('Range: −9.0 to −9.0 %-points')).toBeInTheDocument();
      expect(screen.getByText('Above 0: more in Option B than in Option A. Below 0: less.')).toBeInTheDocument();
      expect(screen.queryByText(/room range/i)).toBeNull();
      unmount();

      renderComparing({ daylight: makeResult({ points: [{ x: 4, y: 0, z: 0, value: 3 }] }) });
      fireEvent.click(screen.getByRole('button', { name: /^daylight$/i }));
      expect(screen.getByRole('checkbox', { name: /show δ/i })).toBeDisabled();
    });

    it("swaps the energy chart's paired bars for the differences when Show Δ is ticked, if both have monthly figures", () => {
      const monthly = (heating: number) => ({ months: ['Jan'], heating: [heating] });
      const withMonthly = (total: number, heating?: number) =>
        ({ ...energy(total, 1200), ...(heating !== undefined ? { monthlyHeatBalance: monthly(heating) } : {}) });
      const renderEnergy = (comparedHeating?: number) => render(
        <ResultsExplorerDialog
          isOpen onClose={() => undefined} buildingName="Building A" result={makeResult()} onApplyVisualization={() => undefined}
          energyResults={withMonthly(45, 10)}
          comparisonOptions={options} comparedOptionId="b" onSelectComparedOption={() => undefined}
          compared={{ name: 'Option B', energy: withMonthly(50, comparedHeating) }}
          currentOptionName="Option A"
        />,
      );

      const { unmount } = renderEnergy(6);
      fireEvent.click(screen.getByRole('button', { name: /^energy$/i }));
      fireEvent.click(screen.getByRole('checkbox', { name: /show δ/i }));
      expect(screen.getByText('Monthly Heat Balance Δ')).toBeInTheDocument();
      expect(screen.getByText('Above 0: more in Option B than in Option A. Below 0: less.')).toBeInTheDocument();
      expect(screen.getByText('Δ: Option B − Option A')).toHaveAttribute('title', 'Difference: Option B minus Option A');
      unmount();

      renderEnergy();
      fireEvent.click(screen.getByRole('button', { name: /^energy$/i }));
      expect(screen.getByRole('checkbox', { name: /show δ/i })).toBeDisabled();
    });

    it('keeps the plans, with a note, when no sensor passes and only passing ones are shown', () => {
      const failing = { sdaPoints: [{ x: 0, y: 0, z: 0, value: 20 }], sdaPassMask: [false], sda: 0 };
      render(<ResultsExplorerDialog isOpen onClose={() => undefined} buildingName="Building A" result={makeResult(failing)} onApplyVisualization={() => undefined} />);
      fireEvent.click(screen.getByRole('button', { name: /^daylight$/i }));
      fireEvent.click(screen.getByRole('button', { name: /sda/i }));
      fireEvent.click(screen.getByRole('checkbox', { name: /show passing sensors only/i }));
      expect(screen.getByText('No sensors on this floor pass sDA.')).toBeInTheDocument();
    });

    it('says so when the other option has no floor with the same number', () => {
      const otherFloor = makeResult({ sensorGrids: [{ ...makeResult().sensorGrids![0], floor_number: 2 }] });
      renderComparing({ daylight: otherFloor });
      fireEvent.click(screen.getByRole('button', { name: /^daylight$/i }));
      expect(screen.getByText('Option B has no floor 1.')).toBeInTheDocument();
    });

    it("adds the other option's embodied carbon per element and the difference", () => {
      renderComparing({});
      fireEvent.click(screen.getByRole('button', { name: /lca/i }));
      // The table's column header, besides the embodied carbon card.
      const deltas = screen.getAllByTitle('Difference: Option B minus Option A');
      expect(deltas).toHaveLength(2);
      deltas.forEach(delta => expect(delta).toHaveTextContent('Δ'));
      // Walls: 1200 here, 900 there; total 2200 against 1900.
      expect(screen.getByText('[kg CO₂e]')).toBeInTheDocument();
      expect(screen.getAllByText('−300')).toHaveLength(2);
    });

    it('says when the chosen option has nothing for this building', () => {
      render(
        <ResultsExplorerDialog
          isOpen
          onClose={() => undefined}
          buildingName="Building A"
          result={makeResult()}
          comparisonOptions={[{ id: 'b', name: 'Option B', unavailableReason: "this building isn't in it" }]}
          comparedOptionId="b"
          onApplyVisualization={() => undefined}
        />
      );
      expect(screen.getByText("Nothing to compare with Option B for this building: this building isn't in it.")).toBeInTheDocument();
    });
  });
});

