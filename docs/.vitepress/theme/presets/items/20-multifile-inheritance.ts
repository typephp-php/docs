import type { PlaygroundPreset } from '../types';

const entryCode = `<?php

declare(strict_types=1);

use App\\Repositories\\UserRepository;

$repo = new UserRepository();

$user = $repo->findUser(42);
echo "✓ Found #{$user['id']}: {$user['username']}\\n\\n";

echo "Passing negative ID to inherited interface contract...\\n";
$repo->findUser(-5);
`;

export default {
  id: 'multifile-inheritance',
  name: 'Multi-File Autoloading & LSP Inheritance',
  badge: 'Multi-File',
  order: 20,
  code: entryCode,
  files: {
    'index.php': entryCode,
    'Contracts/UserRepositoryInterface.php': `<?php

declare(strict_types=1);

namespace App\\Contracts;

interface UserRepositoryInterface
{
    /**
     * @param positive-int $id
     * @return array{id: positive-int, username: non-empty-string}
     */
    public function findUser(int $id): array;
}
`,
    'Repositories/UserRepository.php': `<?php

declare(strict_types=1);

namespace App\\Repositories;

use App\\Contracts\\UserRepositoryInterface;

class UserRepository implements UserRepositoryInterface
{
    public function findUser(int $id): array
    {
        return ['id' => $id, 'username' => 'Alice'];
    }
}
`,
  },
} satisfies PlaygroundPreset;
