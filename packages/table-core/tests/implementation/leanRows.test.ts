import { describe, expect, it } from 'vitest'
import {
  constructTable,
  createFacetedMinMaxValues,
  createFacetedRowModel,
  createFacetedUniqueValues,
  createFilteredRowModel,
  createGroupedRowModel,
  createSortedRowModel,
  filterFns,
  sortFns,
  stockFeatures,
} from '../../src'
import { testFeatures } from '../fixtures/features'
import type { ColumnDef } from '../../src'

interface Item {
  x: number
}

const features = testFeatures({
  ...stockFeatures,
  facetedMinMaxValues: createFacetedMinMaxValues(),
  facetedRowModel: createFacetedRowModel(),
  facetedUniqueValues: createFacetedUniqueValues(),
  filteredRowModel: createFilteredRowModel(),
  groupedRowModel: createGroupedRowModel(),
  sortedRowModel: createSortedRowModel(),
  filterFns,
  sortFns,
})

type Def = ColumnDef<typeof features, Item, any>

const data: Array<Item> = [{ x: 1 }, { x: 2 }, { x: 2 }]
const x: Def = { id: 'x', accessorFn: (row) => row.x, filterFn: 'equals' }
const y: Def = { id: 'y', accessorFn: (row) => -row.x }

const makeTable = (columns: Array<Def>) =>
  constructTable<typeof features, Item>({ features, data, columns })

/** Objects a row owns itself, besides its data and the shared empty sub-rows. */
const ownObjects = (row: object) =>
  Object.entries(row)
    .filter(
      ([key, value]) =>
        typeof value === 'object' && !['original', 'subRows'].includes(key),
    )
    .map(([key]) => key)

describe('lean rows', () => {
  it('keeps no objects per row after values are read', () => {
    const table = makeTable([x, y])
    const { rows } = table.getRowModel()
    rows.forEach((row) => {
      row.getValue('x')
      row.getUniqueValues('y')
      row.getGroupingValue('x')
    })

    expect(rows.flatMap(ownObjects)).toEqual([])
    expect(rows[0]!.subRows).toBe(rows[1]!.subRows)
    expect(table.getFilteredRowModel()).toBe(table.getCoreRowModel())
  })

  it('flags rows while a filter is set and drops the flags with it', () => {
    const table = makeTable([x])
    table.setColumnFilters([{ id: 'x', value: 2 }])
    expect(table.getRowModel().rows).toHaveLength(2)
    expect(table.getCoreRowModel().rows[0]!.columnFilters).toEqual({ x: false })

    table.setColumnFilters([])
    expect(table.getRowModel().rows).toHaveLength(3)
    expect(table.getCoreRowModel().rows[0]!.columnFilters).toEqual({})
  })
})

describe('column reuse', () => {
  it('keeps the instance of an unchanged column def', () => {
    const table = makeTable([x])
    const before = table.getColumn('x')
    table.setOptions((old) => ({ ...old, columns: [x, y] }))

    expect(table.getColumn('x')).toBe(before)
    expect(table.getAllLeafColumns().map((column) => column.id)).toEqual([
      'x',
      'y',
    ])
  })

  it('rebuilds a column that moves into a group or gets another default def', () => {
    const table = makeTable([x])
    const before = table.getColumn('x')
    table.setOptions((old) => ({
      ...old,
      columns: [{ id: 'group', columns: [x] }],
    }))
    const grouped = table.getColumn('x')
    expect(grouped).not.toBe(before)
    expect(grouped!.parent!.id).toBe('group')

    table.setOptions((old) => ({
      ...old,
      columns: [x],
      defaultColumn: { minSize: 7 },
    }))
    expect(table.getColumn('x')!.columnDef.minSize).toBe(7)
  })

  it('reads new values and facets when a def changes under the same id', () => {
    const table = makeTable([x])
    const [row] = table.getCoreRowModel().rows
    expect(table.getColumn('x')!.getFacetedMinMaxValues()).toEqual([1, 2])
    expect(table.getColumn('x')!.getFacetedUniqueValues().get(2)).toBe(2)

    table.setOptions((old) => ({
      ...old,
      columns: [{ ...x, accessorFn: (item: Item) => item.x * 10 }],
    }))
    expect(table.getCoreRowModel().rows[0]).toBe(row)
    expect(row!.getValue('x')).toBe(10)
    expect(table.getColumn('x')!.getFacetedMinMaxValues()).toEqual([10, 20])
    expect(table.getColumn('x')!.getFacetedUniqueValues().get(20)).toBe(2)
  })
})
