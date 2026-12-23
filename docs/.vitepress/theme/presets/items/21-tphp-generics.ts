import type { PlaygroundPreset } from '../types';

const entryCode = `<?php

use TypePHP\\TypePHP;

class User
{
    public function __construct(public string $name) {}
}

class Product
{
    public function __construct(public string $sku) {}
}

class Collection<T>
{
    public list<T> $items = [];

    public function add(T $item): void
    {
        $this->items[] = $item;
    }
}

$users = new Collection<User>();
$users->add(new User('Alice'));
echo "✓ Added: {\$users->items[0]->name}\\n";
echo "✓ Reified type: " . TypePHP::getGenericType($users) . "\\n\\n";

echo "Attempting to add Product into Collection<User>...\\n";
$users->add(new Product('SKU-100'));
`;

export default {
  id: 'tphp-generics',
  name: 'TypePHP Lang (.tphp) Generics',
  badge: '.tphp',
  order: 21,
  code: entryCode,
  files: {
    'index.tphp': entryCode,
  },
} satisfies PlaygroundPreset;
