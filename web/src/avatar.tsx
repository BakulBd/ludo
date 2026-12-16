export function Avatar({ i = 0 }: { i?: number }) {
  const [fur, ear] = [
    ['#ff9140', '#723749'],
    ['#ffd269', '#ac5736'],
    ['#9cd9ce', '#276474'],
    ['#c2b5f6', '#543a8b'],
    ['#eb96a5', '#6c3a71'],
    ['#c1c8e9', '#374473'],
    ['#ffd989', '#b94728'],
    ['#aae780', '#246255'],
  ][i]
  return (
    <svg className="avatar" viewBox="0 0 64 64">
      <circle cx="32" cy="32" r="30" fill={ear} />
      {[1, -1].map((s) => (
        <g key={s} transform={'translate(32 0) scale(' + s + ' 1)'}>
          {[1, 2, 4, 7].includes(i) ? (
            <>
              <circle cx="16" cy="17" r="10" fill={fur} />
              <circle cx="16" cy="17" r="6" fill={ear} />
            </>
          ) : (
            <>
              <path d="M5 16L21 5Q26 2 24 30Z" fill={fur} />
              <path d="M13 17L21 10L20 24" fill={ear} />
            </>
          )}
        </g>
      ))}
      <path d="M7 35Q10 12 32 13T57 35Q62 52 32 57Q2 52 7 35" fill={fur} />
      {i === 5 && <path d="M9 27Q13 12 32 28Q51 12 55 27L50 41H14Z" fill="#636596" />}
      {i === 6 && (
        <path d="M22 15L26 23L28 14H36L38 23L42 15M8 31L16 28L9 26M56 31L48 28L55 26" fill="#994421" />
      )}
      {i === 4 && <path d="M18 14L29 5L32 12L39 4L42 15" fill="#fff096" />}
      <path d="M6 35Q19 30 32 44Q45 30 58 35Q55 55 32 57Q9 54 6 35" fill="#fff2d9" />
      {[21, 43].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy="32" rx="3.5" ry="4.6" fill="#201635" />
          <circle cx={x - 1} cy="30" r="1.25" fill="white" />
          <ellipse cx={x} cy="40" rx="4" ry="2" fill="#ff977d" />
        </g>
      ))}
      <path d="M28 41Q32 39 36 41Q36 45 32 46Q28 45 28 41" fill="#281e36" />
      <path d="M27 47Q29 50 32 46Q35 50 37 47" fill="none" stroke="#281e36" strokeWidth="1.4" />
    </svg>
  )
}
